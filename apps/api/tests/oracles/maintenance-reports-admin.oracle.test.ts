/**
 * This oracle owns maintenance purging (`purgeExpired`), abuse reporting (`createReport`
 * and `src/reports/schemas.ts`), and admin moderation (`listReports`, `resolveReport`,
 * `setPostHidden`, `setUserSuspended`, `findIsAdmin`, and `src/admin/schemas.ts`).
 */
import type { InArgs, InStatement, ResultSet, TransactionMode } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import {
  likes,
  postEmbeddings,
  postIpLogs,
  posts,
  postSimilarCacheItems,
  postSimilarCaches,
  REPORT_DETAIL_MAX,
  reports,
  sessions,
  users,
} from "db";
import { EMBEDDING_DIMENSIONS } from "db/constants";
import { eq } from "drizzle-orm";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/maintenance/*; apps/api/src/reports/*; apps/api/src/admin/*; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: trimmed non-empty report targets, trim-before-max detail length, exact 90-day cutoff/limit-500 purge boundaries, and moderation error/timestamp contracts.";

const L_MAINT =
  "M1 90-day retention purge boundaries, cascades, 500-row cap, and PurgeError target";
const L_REPORT = "R1 report target visibility, open dedupe, resolved re-report, and strict schemas";
const L_ADMIN = "A1 admin moderation, session revocation, report pagination, and schema guards";

let sharedDbPromise: Promise<Database> | null = null;
async function getCleanDb(): Promise<Database> {
  if (!sharedDbPromise) {
    sharedDbPromise = createTestDb();
  }
  const db = await sharedDbPromise;
  await db.$client.batch(
    [
      "DELETE FROM post_similar_cache_items",
      "DELETE FROM post_similar_caches",
      "DELETE FROM reports",
      "DELETE FROM post_ip_logs",
      "DELETE FROM post_embeddings",
      "DELETE FROM likes",
      "DELETE FROM listening_logs",
      "DELETE FROM posts",
      "DELETE FROM favorite_songs",
      "DELETE FROM favorite_artists",
      "DELETE FROM sessions",
      "DELETE FROM accounts",
      "DELETE FROM songs",
      "DELETE FROM artists",
      "DELETE FROM users",
    ],
    "write",
  );
  return db;
}

const NOW = new Date("2026-11-17T00:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const CUTOFF_90 = new Date(NOW.getTime() - 90 * DAY_MS);

// =====================================================================
// Property 1: maintenance/purge-expired
// =====================================================================

type PurgeCaseId =
  | "boundaryRetentionAndCascades"
  | "purgeLimit500Cap"
  | "faultUsers"
  | "faultPosts"
  | "faultIpLogs"
  | "faultSimilarCaches";

const PURGE_CASES: ReadonlyArray<PurgeCaseId> = [
  "boundaryRetentionAndCascades",
  "purgeLimit500Cap",
  "faultUsers",
  "faultPosts",
  "faultIpLogs",
  "faultSimilarCaches",
];

oracleProperty({
  id: "maintenance/purge-expired",
  owns: [
    "src/maintenance/usecases/purge-expired.ts#purgeExpired",
    "src/maintenance/repository.ts#purgeRows",
    "src/maintenance/repository.ts#purgeExpiredSimilarCaches",
  ],
  law: {
    statement:
      "purgeExpired deletes rows strictly before 90 days (users, posts, post_ip_logs) or strictly before now (post_similar_caches) up to 500 rows per category per run, cascades child rows (and nulls report refs), and returns PurgeError with target label and cause on failure.",
    authority: AUTHORITY,
    limits: "Uses fixed cutoff clock and DB error injection.",
  },
  histories: {
    enumerated: PURGE_CASES.map((id) => ({ id })),
    states: [...PURGE_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: PurgeCaseId }) => {
    switch (h.id) {
      case "boundaryRetentionAndCascades":
        return {
          counts: { users: 1, posts: 1, ipLogs: 1, similarCaches: 1 },
          remainingUsers: ["uActive", "uExact"],
          remainingPosts: ["pActive", "pDelExact"],
          remainingIpPosts: ["pDelExact"],
          remainingCacheFlags: [0],
          remainingCacheItems: 1,
          likesLen: 0,
        };
      case "purgeLimit500Cap":
        return {
          firstCounts: { users: 500, posts: 500, ipLogs: 500, similarCaches: 500 },
          secondCounts: { users: 2, posts: 2, ipLogs: 2, similarCaches: 2 },
        };
      case "faultUsers":
        return { name: "PurgeError", target: "ユーザー", causeIsBoom: true };
      case "faultPosts":
        return { name: "PurgeError", target: "投稿", causeIsBoom: true };
      case "faultIpLogs":
        return { name: "PurgeError", target: "IP ログ", causeIsBoom: true };
      case "faultSimilarCaches":
        return { name: "PurgeError", target: "類似検索キャッシュ", causeIsBoom: true };
    }
  },
  driver: async (h: { id: PurgeCaseId }, observe) => {
    try {
      const { purgeExpired } = await import("../../src/maintenance/usecases/purge-expired.ts");
      const db = await getCleanDb();

      if (h.id === "boundaryRetentionAndCascades") {
        await db.insert(users).values([
          { id: "uActive", name: "Active", email: "a@x", publicId: "pubAct" },
          { id: "uExact", name: "Exact", email: "e@x", publicId: "pubEx", deletedAt: CUTOFF_90 },
          {
            id: "uExpired",
            name: "Exp",
            email: "x@x",
            publicId: "pubExp",
            deletedAt: new Date(CUTOFF_90.getTime() - 1),
          },
        ]);
        await db.insert(posts).values([
          { id: "pActive", userId: "uActive", content: "keep" },
          { id: "pDelExact", userId: "uActive", content: "exact", deletedAt: CUTOFF_90 },
          {
            id: "pDelExp",
            userId: "uActive",
            content: "exp",
            deletedAt: new Date(CUTOFF_90.getTime() - 1),
          },
          { id: "pByExpUser", userId: "uExpired", content: "cascade" },
        ]);
        await db.insert(likes).values({ userId: "uActive", postId: "pDelExp" });
        await db.insert(postIpLogs).values([
          { postId: "pDelExact", userId: "uActive", ipAddress: "1.1.1.1", createdAt: CUTOFF_90 },
          {
            postId: "pActive",
            userId: "uActive",
            ipAddress: "1.1.1.2",
            createdAt: new Date(CUTOFF_90.getTime() - 1),
          },
        ]);
        await db.insert(postSimilarCaches).values([
          { postId: "pActive", includeSameSong: 0, expiresAt: NOW },
          { postId: "pActive", includeSameSong: 1, expiresAt: new Date(NOW.getTime() - 1) },
        ]);
        await db.insert(postSimilarCacheItems).values([
          { postId: "pActive", includeSameSong: 0, rank: 0, similarPostId: "pActive" },
          { postId: "pActive", includeSameSong: 1, rank: 0, similarPostId: "pActive" },
        ]);

        const counts = await purgeExpired({ db, now: NOW });
        if (counts instanceof Error) {
          observe("purge", { errName: counts.name });
          return;
        }
        observe("purge", {
          counts,
          remainingUsers: (await db.select({ id: users.id }).from(users)).map((r) => r.id).sort(),
          remainingPosts: (await db.select({ id: posts.id }).from(posts)).map((r) => r.id).sort(),
          remainingIpPosts: (await db.select({ id: postIpLogs.postId }).from(postIpLogs)).map(
            (r) => r.id,
          ),
          remainingCacheFlags: (
            await db.select({ flag: postSimilarCaches.includeSameSong }).from(postSimilarCaches)
          ).map((r) => r.flag),
          remainingCacheItems: (await db.select().from(postSimilarCacheItems)).length,
          likesLen: (await db.select().from(likes)).length,
        });
        return;
      }

      if (h.id === "purgeLimit500Cap") {
        const expDate = new Date(CUTOFF_90.getTime() - 1000);
        const expCacheDate = new Date(NOW.getTime() - 1000);
        await db.insert(users).values({
          id: "uHost",
          name: "Host",
          email: "host@x",
          publicId: "pubHost",
        });
        await db.insert(users).values(
          Array.from({ length: 502 }, (_, i) => ({
            id: `delU_${i}`,
            name: "Del",
            email: `d${i}@x`,
            publicId: `pubDU_${i}`,
            deletedAt: expDate,
          })),
        );
        await db.insert(posts).values([
          ...Array.from({ length: 502 }, (_, i) => ({
            id: `delP_${i}`,
            userId: "uHost",
            content: "d",
            deletedAt: expDate,
          })),
          ...Array.from({ length: 502 }, (_, i) => ({
            id: `ipHostP_${i}`,
            userId: "uHost",
            content: "h",
          })),
        ]);
        await db.insert(postIpLogs).values(
          Array.from({ length: 502 }, (_, i) => ({
            postId: `ipHostP_${i}`,
            userId: "uHost",
            ipAddress: "1.1.1.1",
            createdAt: expDate,
          })),
        );
        await db.insert(postSimilarCaches).values(
          Array.from({ length: 502 }, (_, i) => ({
            postId: `ipHostP_${i}`,
            includeSameSong: 0,
            expiresAt: expCacheDate,
          })),
        );

        const firstCounts = await purgeExpired({ db, now: NOW });
        const secondCounts = await purgeExpired({ db, now: NOW });
        if (firstCounts instanceof Error || secondCounts instanceof Error) {
          const purgeErr = firstCounts instanceof Error ? firstCounts : secondCounts;
          observe("purge", {
            errName: purgeErr instanceof Error ? purgeErr.name : null,
          });
          return;
        }
        observe("purge", { firstCounts, secondCounts });
        return;
      }

      // Fault injection
      const boom = new Error("purge boom");
      const client = db.$client;
      const origExecute = client.execute.bind(client);
      const matchSql =
        h.id === "faultUsers"
          ? 'delete from "users"'
          : h.id === "faultPosts"
            ? 'delete from "posts"'
            : h.id === "faultIpLogs"
              ? 'delete from "post_ip_logs"'
              : 'delete from "post_similar_caches"';
      client.execute = async (stmt: InStatement | string, args?: InArgs): Promise<ResultSet> => {
        const s = (typeof stmt === "string" ? stmt : stmt.sql).toLowerCase();
        if (s.includes(matchSql)) {
          throw boom;
        }
        return typeof stmt === "string" ? origExecute(stmt, args) : origExecute(stmt);
      };

      try {
        const err = await purgeExpired({ db, now: NOW });
        if (!(err instanceof Error)) {
          observe("purge", { unexpectedOk: true });
          return;
        }
        observe("purge", {
          name: err.name,
          target: "target" in err ? err.target : null,
          causeIsBoom:
            err.cause === boom || (err.cause instanceof Error && err.cause.cause === boom),
        });
      } finally {
        client.execute = origExecute;
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_MAINT);
    }
    const obs = trace.find((o) => o.checkpoint === "purge")?.value;
    if (!obs) {
      return violation("purge", "missing purge observation", L_MAINT);
    }
    return differs("purge", L_MAINT, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 2: reports/createReport & schemas
// =====================================================================

type ReportCaseId =
  | "postAndUserDedupeAndResolvedRereport"
  | "invisibleTargetsAndSelfReport"
  | "reportDbFaults"
  | "reportInputSchemas";

const REPORT_CASES: ReadonlyArray<ReportCaseId> = [
  "postAndUserDedupeAndResolvedRereport",
  "invisibleTargetsAndSelfReport",
  "reportDbFaults",
  "reportInputSchemas",
];

oracleProperty({
  id: "reports/create-and-schemas",
  owns: [
    "src/reports/usecases/create-report.ts#createReport",
    "src/reports/repository.ts#findVisiblePostAuthorId",
    "src/reports/repository.ts#findActiveUserId",
    "src/reports/repository.ts#insertReport",
    "src/reports/schemas.ts",
  ],
  law: {
    statement:
      "createReport verifies non-self visible targets (post or active user), records author as targetUserId for posts, deduplicates open reports idempotently, permits re-reporting after resolved/dismissed, converts DB faults to ReportQueryError, and validates trimmed non-empty targets and trim-before-max detail.",
    authority: AUTHORITY,
    limits: "Covers all report target states, DB faults, and schema variants.",
  },
  histories: {
    enumerated: REPORT_CASES.map((id) => ({ id })),
    states: [...REPORT_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: ReportCaseId }, observe) => {
    try {
      const [
        { createReportInput },
        { findActiveUserId, findVisiblePostAuthorId },
        { createReport },
      ] = await Promise.all([
        import("../../src/reports/schemas.ts"),
        import("../../src/reports/repository.ts"),
        import("../../src/reports/usecases/create-report.ts"),
      ]);
      const db = await getCleanDb();
      await db.insert(users).values([
        { id: "author", name: "Author", email: "a@x", publicId: "pubAuthor" },
        { id: "reporter", name: "Rep", email: "r@x", publicId: "pubRep" },
        { id: "uSusp", name: "Susp", email: "s@x", publicId: "pubSusp", suspendedAt: NOW },
        { id: "uDel", name: "Del", email: "d@x", publicId: "pubDel", deletedAt: NOW },
      ]);
      await db.insert(posts).values([
        { id: "pPub", userId: "author", content: "pub" },
        { id: "pPriv", userId: "author", content: "priv", visibility: "private" },
        { id: "pHid", userId: "author", content: "hid", hiddenAt: NOW },
        { id: "pDel", userId: "author", content: "del", deletedAt: NOW },
        { id: "pSusp", userId: "uSusp", content: "by susp" },
        { id: "pDelAuth", userId: "uDel", content: "by del" },
      ]);

      if (h.id === "postAndUserDedupeAndResolvedRereport") {
        const rPost1 = await createReport({
          db,
          reporterId: "reporter",
          input: { postId: "pPub", reason: "spam", detail: "detail 1" },
        });
        const rPost2 = await createReport({
          db,
          reporterId: "reporter",
          input: { postId: "pPub", reason: "spam", detail: "detail 2" },
        });
        const rUser1 = await createReport({
          db,
          reporterId: "reporter",
          input: { publicId: "pubAuthor", reason: "impersonation" },
        });
        const rUser2 = await createReport({
          db,
          reporterId: "reporter",
          input: { publicId: "pubAuthor", reason: "harassment", detail: null },
        });
        await db.update(reports).set({ status: "resolved" });
        const rPostAfterResolve = await createReport({
          db,
          reporterId: "reporter",
          input: { postId: "pPub", reason: "other", detail: "reopened" },
        });
        const rUserAfterResolve = await createReport({
          db,
          reporterId: "reporter",
          input: { publicId: "pubAuthor", reason: "other" },
        });

        const all = await db.select().from(reports);
        const postReps = all.filter((r) => r.postId === "pPub");
        const userReps = all.filter((r) => r.postId === null && r.targetUserId === "author");
        const validIds = all.every((r) => typeof r.id === "string" && /^[a-z0-9]{12}$/.test(r.id));
        observe("rep", {
          ok:
            rPost1 === null &&
            rPost2 === null &&
            rUser1 === null &&
            rUser2 === null &&
            rPostAfterResolve === null &&
            rUserAfterResolve === null &&
            validIds &&
            postReps.length === 2 &&
            postReps.every((r) => r.targetUserId === "author") &&
            postReps.some((r) => r.detail === "detail 1") &&
            userReps.length === 2 &&
            userReps.every((r) => r.detail === null),
        });
        return;
      }

      if (h.id === "invisibleTargetsAndSelfReport") {
        const selfPost = await createReport({
          db,
          reporterId: "author",
          input: { postId: "pPub", reason: "spam" },
        });
        const selfUser = await createReport({
          db,
          reporterId: "author",
          input: { publicId: "pubAuthor", reason: "spam" },
        });
        const badTargets = await Promise.all([
          createReport({
            db,
            reporterId: "reporter",
            input: { postId: "missing", reason: "spam" },
          }),
          createReport({ db, reporterId: "reporter", input: { postId: "pPriv", reason: "spam" } }),
          createReport({ db, reporterId: "reporter", input: { postId: "pHid", reason: "spam" } }),
          createReport({ db, reporterId: "reporter", input: { postId: "pDel", reason: "spam" } }),
          createReport({ db, reporterId: "reporter", input: { postId: "pSusp", reason: "spam" } }),
          createReport({
            db,
            reporterId: "reporter",
            input: { postId: "pDelAuth", reason: "spam" },
          }),
          createReport({
            db,
            reporterId: "reporter",
            input: { publicId: "missing", reason: "spam" },
          }),
          createReport({
            db,
            reporterId: "reporter",
            input: { publicId: "pubSusp", reason: "spam" },
          }),
          createReport({
            db,
            reporterId: "reporter",
            input: { publicId: "pubDel", reason: "spam" },
          }),
        ]);
        observe("rep", {
          ok:
            selfPost instanceof Error &&
            selfPost.name === "SelfReportError" &&
            selfUser instanceof Error &&
            selfUser.name === "SelfReportError" &&
            badTargets.every((t) => t instanceof Error && t.name === "ReportTargetNotFoundError"),
        });
        return;
      }

      if (h.id === "reportDbFaults") {
        const boom = new Error("report db boom");
        const client = db.$client;
        const origExecute = client.execute.bind(client);
        let failMode: "posts" | "users" | "insert" | null = null;
        let insertAttempts = 0;
        const recordedSql: Array<string> = [];
        client.execute = async (stmt: InStatement | string, args?: InArgs): Promise<ResultSet> => {
          const s = (typeof stmt === "string" ? stmt : stmt.sql).toLowerCase();
          recordedSql.push(s);
          if (s.includes('insert into "reports"')) {
            insertAttempts += 1;
          }
          if (
            (failMode === "posts" && s.includes('from "posts"')) ||
            (failMode === "users" && s.includes('from "users"')) ||
            (failMode === "insert" && s.includes('insert into "reports"'))
          ) {
            throw boom;
          }
          return typeof stmt === "string" ? origExecute(stmt, args) : origExecute(stmt);
        };
        try {
          failMode = "posts";
          const e1 = await createReport({
            db,
            reporterId: "reporter",
            input: { postId: "pPub", reason: "spam" },
          });
          failMode = "users";
          const e2 = await createReport({
            db,
            reporterId: "reporter",
            input: { publicId: "pubAuthor", reason: "spam" },
          });
          failMode = "insert";
          const e3 = await createReport({
            db,
            reporterId: "reporter",
            input: { postId: "pPub", reason: "spam" },
          });
          failMode = null;
          recordedSql.length = 0;
          const postAuthor = await findVisiblePostAuthorId({ db, postId: "pPub" });
          const postSqlOk =
            recordedSql.length === 1 &&
            !recordedSql[0].includes('"content"') &&
            postAuthor === "author";
          recordedSql.length = 0;
          const activeId = await findActiveUserId({ db, publicId: "pubAuthor" });
          const userSqlOk =
            recordedSql.length === 1 &&
            !recordedSql[0].includes('"email"') &&
            activeId === "author";
          const hasBoom = (e: unknown) =>
            e instanceof Error &&
            (e.cause === boom || (e.cause instanceof Error && e.cause.cause === boom));
          observe("rep", {
            ok:
              e1 instanceof Error &&
              e1.name === "ReportQueryError" &&
              hasBoom(e1) &&
              e2 instanceof Error &&
              e2.name === "ReportQueryError" &&
              hasBoom(e2) &&
              insertAttempts === 1 &&
              e3 instanceof Error &&
              e3.name === "ReportQueryError" &&
              e3.cause !== undefined &&
              postSqlOk &&
              userSqlOk,
          });
        } finally {
          client.execute = origExecute;
        }
        return;
      }

      // reportInputSchemas
      const paddedMaxDetail = ` ${"d".repeat(REPORT_DETAIL_MAX)} `;
      const r1 = createReportInput.safeParse({
        postId: " p1 ",
        reason: "spam",
        detail: paddedMaxDetail,
      });
      const r2 = createReportInput.safeParse({ publicId: " u1 ", reason: "other", detail: "   " });
      const r3 = createReportInput.safeParse({
        publicId: "u1",
        reason: "inappropriate",
        detail: null,
      });
      const bads = [
        { reason: "spam" },
        { postId: "p1", publicId: "u1", reason: "spam" },
        { postId: "", reason: "spam" },
        { postId: "   ", reason: "spam" },
        { publicId: "", reason: "spam" },
        { publicId: "   ", reason: "spam" },
        { postId: "p1", reason: "spam", extra: 1 },
        { publicId: "u1", reason: "spam", extra: 1 },
        { postId: "p1", reason: "spam", detail: "d".repeat(REPORT_DETAIL_MAX + 1) },
        { postId: "p1", reason: "unknown" },
      ];
      observe("rep", {
        ok:
          r1.success &&
          "postId" in r1.data &&
          r1.data.postId === "p1" &&
          r1.data.detail === "d".repeat(REPORT_DETAIL_MAX) &&
          r2.success &&
          "publicId" in r2.data &&
          r2.data.publicId === "u1" &&
          r2.data.detail === null &&
          r3.success &&
          r3.data.detail === null &&
          bads.every((b) => !createReportInput.safeParse(b).success),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_REPORT);
    }
    const obs = trace.find((o) => o.checkpoint === "rep")?.value;
    if (!obs) {
      return violation("rep", "missing rep observation", L_REPORT);
    }
    return differs("rep", L_REPORT, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 3: admin moderation, queries, and schemas
// =====================================================================

type AdminCaseId =
  | "findIsAdminAndListReportsCapOrderPurged"
  | "resolveReportAndPostHidden"
  | "setUserSuspendedAndSessions"
  | "adminDbFaultsAndOutputError"
  | "adminSchemas";

const ADMIN_CASES: ReadonlyArray<AdminCaseId> = [
  "findIsAdminAndListReportsCapOrderPurged",
  "resolveReportAndPostHidden",
  "setUserSuspendedAndSessions",
  "adminDbFaultsAndOutputError",
  "adminSchemas",
];

oracleProperty({
  id: "admin/moderate-and-reports",
  owns: [
    "src/admin/usecases/moderate.ts#resolveReport",
    "src/admin/usecases/moderate.ts#setPostHidden",
    "src/admin/usecases/moderate.ts#setUserSuspended",
    "src/admin/usecases/list-reports.ts#listReports",
    "src/admin/repository.ts#findIsAdmin",
    "src/admin/repository.ts#findReports",
    "src/admin/repository.ts#updateReportStatus",
    "src/admin/repository.ts#updatePostHidden",
    "src/admin/repository.ts#updateUserSuspended",
    "src/admin/repository.ts#findUserIdByPublicId",
    "src/admin/schemas.ts",
  ],
  law: {
    statement:
      "findIsAdmin reads is_admin; listReports filters by status in createdAt desc order capped at 100 allowing purged null relations; resolveReport/setPostHidden/setUserSuspended enforce existence, self-suspend protection, embedding cleanup, session revocation, and updatedAt preservation; DB/output errors return AdminQueryError/ReportsOutputError.",
    authority: AUTHORITY,
    limits: "Seeds 102 reports to verify LIMIT=100 cap and desc order.",
  },
  histories: {
    enumerated: ADMIN_CASES.map((id) => ({ id })),
    states: [...ADMIN_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: AdminCaseId }, observe) => {
    try {
      const [
        { adminReportOutput, listReportsQuery, resolveReportInput },
        { findIsAdmin, findReports, findUserIdByPublicId, updateUserSuspended },
        { listReports },
        { resolveReport, setPostHidden, setUserSuspended },
      ] = await Promise.all([
        import("../../src/admin/schemas.ts"),
        import("../../src/admin/repository.ts"),
        import("../../src/admin/usecases/list-reports.ts"),
        import("../../src/admin/usecases/moderate.ts"),
      ]);
      const db = await getCleanDb();
      await db.insert(users).values([
        { id: "admin", name: "Admin", email: "adm@x", publicId: "pubAdm", isAdmin: true },
        { id: "u1", name: "U1", email: "u1@x", publicId: "pubU1" },
        { id: "u2", name: "U2", email: "u2@x", publicId: "pubU2" },
        { id: "uDel", name: "Del", email: "d@x", publicId: "pubDel", deletedAt: NOW },
      ]);
      await db.insert(posts).values([
        { id: "p1", userId: "u1", content: "c1", createdAt: NOW, updatedAt: NOW },
        {
          id: "pDel",
          userId: "u1",
          content: "cdel",
          deletedAt: NOW,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]);

      if (h.id === "findIsAdminAndListReportsCapOrderPurged") {
        const isAdm = await findIsAdmin({ db, userId: "admin" });
        const notAdm = await findIsAdmin({ db, userId: "u1" });
        const missAdm = await findIsAdmin({ db, userId: "missing" });

        const extraPosts = Array.from({ length: 102 }, (_, i) => ({
          id: `pRep_${i}`,
          userId: "u1",
          content: `c_${i}`,
          createdAt: NOW,
          updatedAt: NOW,
        }));
        await db.insert(posts).values(extraPosts);
        const openRows = Array.from({ length: 102 }, (_, i) => ({
          id: `rOpen_${String(i).padStart(3, "0")}`,
          reporterId: i === 101 ? null : "u2",
          postId: i === 101 ? null : `pRep_${i}`,
          targetUserId: i === 101 ? null : "u1",
          reason: "spam" as const,
          status: "open" as const,
          createdAt: new Date(NOW.getTime() + i * 1000),
        }));
        await db.insert(reports).values(openRows.slice(0, 60));
        await db.insert(reports).values([
          ...openRows.slice(60),
          {
            id: "rClosed",
            reporterId: "u2",
            postId: "p1",
            targetUserId: "u1",
            reason: "other",
            status: "resolved",
            createdAt: new Date(NOW.getTime() + 999_000),
          },
        ]);

        const open = await listReports({ db, status: "open" });
        const closed = await listReports({ db, status: "resolved" });
        const rawClosed = await findReports({ db, status: "resolved", limit: 100 });
        const rawItem = !(rawClosed instanceof Error) ? rawClosed[0] : undefined;
        const rawKeysOk =
          rawItem !== undefined &&
          Object.keys(rawItem).sort().join(",") ===
            "createdAt,detail,id,post,reason,reporter,status,targetUser" &&
          rawItem.reporter !== null &&
          Object.keys(rawItem.reporter).sort().join(",") === "name,publicId" &&
          rawItem.targetUser !== null &&
          Object.keys(rawItem.targetUser).sort().join(",") === "name,publicId,suspendedAt" &&
          rawItem.post !== null &&
          Object.keys(rawItem.post).sort().join(",") === "content,deletedAt,hiddenAt,id";
        observe("adm", {
          ok:
            isAdm === true &&
            notAdm === false &&
            missAdm === false &&
            !(open instanceof Error) &&
            open.reports.length === 100 &&
            open.reports[0]?.id === "rOpen_101" &&
            open.reports[0]?.reporter === null &&
            open.reports[0]?.targetUser === null &&
            open.reports[0]?.post === null &&
            open.reports[1]?.id === "rOpen_100" &&
            !(closed instanceof Error) &&
            closed.reports.map((r) => r.id).join(",") === "rClosed" &&
            rawKeysOk,
        });
        return;
      }

      if (h.id === "resolveReportAndPostHidden") {
        await db.insert(reports).values({
          id: "rep1",
          reporterId: "u2",
          postId: "p1",
          targetUserId: "u1",
          reason: "spam",
          status: "open",
        });
        await db.insert(postEmbeddings).values([
          {
            postId: "p1",
            embedding: Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.1),
            norm: 1,
            model: "m",
          },
          {
            postId: "pDel",
            embedding: Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.2),
            norm: 1,
            model: "m",
          },
        ]);

        const res1 = await resolveReport({ db, reportId: "rep1", status: "dismissed" });
        const [repRow] = await db.select().from(reports).where(eq(reports.id, "rep1"));
        const resMiss = await resolveReport({ db, reportId: "missing", status: "resolved" });

        const h1 = await setPostHidden({ db, postId: "p1", hidden: true });
        const [pHid] = await db.select().from(posts).where(eq(posts.id, "p1"));
        const embAfter = await db
          .select()
          .from(postEmbeddings)
          .where(eq(postEmbeddings.postId, "p1"));
        const otherEmbAfter = await db
          .select()
          .from(postEmbeddings)
          .where(eq(postEmbeddings.postId, "pDel"));
        const h2 = await setPostHidden({ db, postId: "p1", hidden: false });
        const [pUnhid] = await db.select().from(posts).where(eq(posts.id, "p1"));
        const hDel = await setPostHidden({ db, postId: "pDel", hidden: true });
        const hMiss = await setPostHidden({ db, postId: "missing", hidden: true });

        observe("adm", {
          ok:
            !(res1 instanceof Error) &&
            res1.status === "dismissed" &&
            repRow?.status === "dismissed" &&
            repRow?.resolvedAt instanceof Date &&
            resMiss instanceof Error &&
            resMiss.name === "ReportNotFoundError" &&
            resMiss.message.includes("missing") &&
            !(h1 instanceof Error) &&
            h1.hidden === true &&
            pHid?.hiddenAt instanceof Date &&
            pHid?.updatedAt.getTime() === NOW.getTime() &&
            embAfter.length === 0 &&
            otherEmbAfter.length === 1 &&
            !(h2 instanceof Error) &&
            h2.hidden === false &&
            pUnhid?.hiddenAt === null &&
            pUnhid?.updatedAt.getTime() === NOW.getTime() &&
            !(hDel instanceof Error) &&
            hDel.hidden === true &&
            hMiss instanceof Error &&
            hMiss.name === "AdminTargetNotFoundError" &&
            hMiss.message.includes("投稿") &&
            hMiss.message.includes("missing"),
        });
        return;
      }

      if (h.id === "setUserSuspendedAndSessions") {
        await db.insert(sessions).values([
          {
            id: "sU1",
            token: "t1",
            userId: "u1",
            expiresAt: new Date("2030-01-01"),
            updatedAt: NOW,
          },
          {
            id: "sU2",
            token: "t2",
            userId: "u2",
            expiresAt: new Date("2030-01-01"),
            updatedAt: NOW,
          },
        ]);
        const s1 = await setUserSuspended({
          db,
          adminId: "admin",
          publicId: "pubU1",
          suspended: true,
        });
        const [u1Susp] = await db.select().from(users).where(eq(users.id, "u1"));
        const [u2Unaffected] = await db.select().from(users).where(eq(users.id, "u2"));
        const sU1 = await db.select().from(sessions).where(eq(sessions.userId, "u1"));
        const sU2 = await db.select().from(sessions).where(eq(sessions.userId, "u2"));
        const s2 = await setUserSuspended({
          db,
          adminId: "admin",
          publicId: "pubU1",
          suspended: false,
        });
        const [u1Unsusp] = await db.select().from(users).where(eq(users.id, "u1"));
        const updHit = await updateUserSuspended({ db, userId: "u2", suspended: true });
        const updMiss = await updateUserSuspended({ db, userId: "missing", suspended: true });
        const updRestore = await updateUserSuspended({ db, userId: "u2", suspended: false });
        const self = await setUserSuspended({
          db,
          adminId: "admin",
          publicId: "pubAdm",
          suspended: true,
        });
        const miss = await setUserSuspended({
          db,
          adminId: "admin",
          publicId: "missing",
          suspended: true,
        });
        const del = await setUserSuspended({
          db,
          adminId: "admin",
          publicId: "pubDel",
          suspended: true,
        });

        observe("adm", {
          ok:
            !(s1 instanceof Error) &&
            s1.suspended === true &&
            u1Susp?.suspendedAt instanceof Date &&
            u2Unaffected?.suspendedAt === null &&
            sU1.length === 0 &&
            sU2.length === 1 &&
            !(s2 instanceof Error) &&
            s2.suspended === false &&
            u1Unsusp?.suspendedAt === null &&
            updHit === "u2" &&
            updMiss === null &&
            updRestore === "u2" &&
            self instanceof Error &&
            self.name === "SelfSuspendError" &&
            miss instanceof Error &&
            miss.name === "AdminTargetNotFoundError" &&
            miss.message.includes("ユーザー") &&
            miss.message.includes("missing") &&
            del instanceof Error &&
            del.name === "AdminTargetNotFoundError",
        });
        return;
      }

      if (h.id === "adminDbFaultsAndOutputError") {
        const boom = new Error("admin boom");
        const client = db.$client;
        const origExecute = client.execute.bind(client);
        const origBatch = client.batch.bind(client);
        let failAll = true;
        const recordedSql: Array<string> = [];
        let batchCallsDuringFailAll = 0;
        client.execute = async (stmt: InStatement | string, args?: InArgs): Promise<ResultSet> => {
          const s = (typeof stmt === "string" ? stmt : stmt.sql).toLowerCase();
          recordedSql.push(s);
          if (failAll) {
            throw boom;
          }
          return typeof stmt === "string" ? origExecute(stmt, args) : origExecute(stmt);
        };
        client.batch = async (
          stmts: Array<InStatement | [string, InArgs?]>,
          mode?: TransactionMode,
        ): Promise<Array<ResultSet>> => {
          if (failAll) {
            batchCallsDuringFailAll += 1;
            throw boom;
          }
          return origBatch(stmts, mode);
        };
        try {
          const e1 = await findIsAdmin({ db, userId: "admin" });
          const e2 = await listReports({ db, status: "open" });
          const e3 = await resolveReport({ db, reportId: "r1", status: "resolved" });
          const e4 = await setPostHidden({ db, postId: "p1", hidden: true });
          batchCallsDuringFailAll = 0;
          const e5 = await setUserSuspended({
            db,
            adminId: "admin",
            publicId: "pubU1",
            suspended: true,
          });
          const e5NoBatch = batchCallsDuringFailAll === 0;
          failAll = false;
          // Now allow lookup in setUserSuspended to succeed, then fail updateUserSuspended batch
          client.batch = async () => {
            throw boom;
          };
          const e6 = await setUserSuspended({
            db,
            adminId: "admin",
            publicId: "pubU1",
            suspended: true,
          });

          client.batch = origBatch;

          recordedSql.length = 0;
          const isAdminVal = await findIsAdmin({ db, userId: "admin" });
          const adminSqlOk =
            recordedSql.length === 1 && !recordedSql[0].includes('"email"') && isAdminVal === true;
          recordedSql.length = 0;
          const foundUid = await findUserIdByPublicId({ db, publicId: "pubU1" });
          const uidSqlOk =
            recordedSql.length === 1 && !recordedSql[0].includes('"email"') && foundUid === "u1";

          await origExecute("PRAGMA ignore_check_constraints = ON");
          await db.insert(reports).values({
            id: "rBad",
            reporterId: "u2",
            postId: "p1",
            targetUserId: "u1",
            reason: "spam",
          });
          await origExecute({
            sql: 'update "reports" set "reason" = ? where "id" = ?',
            args: ["invalid_reason", "rBad"],
          });
          await origExecute("PRAGMA ignore_check_constraints = OFF");
          const outErr = await listReports({ db, status: "open" });

          const hasBoom = (e: unknown) =>
            e instanceof Error &&
            (e.cause === boom || (e.cause instanceof Error && e.cause.cause === boom));
          observe("adm", {
            ok:
              [e1, e2, e3, e4, e5, e6].every(
                (e) => e instanceof Error && e.name === "AdminQueryError" && hasBoom(e),
              ) &&
              e5NoBatch &&
              adminSqlOk &&
              uidSqlOk &&
              outErr instanceof Error &&
              outErr.name === "ReportsOutputError" &&
              outErr.cause !== undefined,
          });
        } finally {
          client.execute = origExecute;
          client.batch = origBatch;
        }
        return;
      }

      // adminSchemas
      const qDef = listReportsQuery.parse({});
      const qRes = listReportsQuery.safeParse({ status: "dismissed" });
      const qBad = !listReportsQuery.safeParse({ status: "bad" }).success;
      const rRes = resolveReportInput.safeParse({ status: "resolved" });
      const rNoOpen = !resolveReportInput.safeParse({ status: "open" }).success;
      const outNulls = adminReportOutput.safeParse({
        id: "r1",
        reason: "spam",
        detail: null,
        status: "open",
        createdAt: NOW,
        reporter: null,
        targetUser: null,
        post: null,
      });
      const outFull = adminReportOutput.safeParse({
        id: "r2",
        reason: "other",
        detail: "details",
        status: "resolved",
        createdAt: NOW,
        reporter: { publicId: "pubRep", name: "Reporter" },
        targetUser: { publicId: "pubTar", name: "Target", suspendedAt: NOW },
        post: { id: "p2", content: "body", hiddenAt: NOW, deletedAt: null },
      });
      observe("adm", {
        ok:
          qDef.status === "open" &&
          qRes.success &&
          qBad &&
          rRes.success &&
          rNoOpen &&
          outNulls.success &&
          outFull.success &&
          outFull.data.id === "r2" &&
          outFull.data.reason === "other" &&
          outFull.data.detail === "details" &&
          outFull.data.status === "resolved" &&
          outFull.data.createdAt.getTime() === NOW.getTime() &&
          outFull.data.reporter?.publicId === "pubRep" &&
          outFull.data.reporter?.name === "Reporter" &&
          outFull.data.targetUser?.publicId === "pubTar" &&
          outFull.data.targetUser?.name === "Target" &&
          outFull.data.targetUser?.suspendedAt?.getTime() === NOW.getTime() &&
          outFull.data.post?.id === "p2" &&
          outFull.data.post?.content === "body" &&
          outFull.data.post?.hiddenAt?.getTime() === NOW.getTime() &&
          outFull.data.post?.deletedAt === null,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_ADMIN);
    }
    const obs = trace.find((o) => o.checkpoint === "adm")?.value;
    if (!obs) {
      return violation("adm", "missing adm observation", L_ADMIN);
    }
    return differs("adm", L_ADMIN, obs, owed) ?? pass;
  },
});
