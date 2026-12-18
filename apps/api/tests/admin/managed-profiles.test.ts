import { users } from "db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import {
  ACTING_PROFILE_HEADER,
  ACTING_PROFILE_REJECTED_HEADER,
  createActingProfileMiddleware,
} from "../../src/admin/acting-profile.ts";
import { createAdminRoutes } from "../../src/admin/routes.ts";
import {
  createManagedProfile,
  listManagedProfiles,
} from "../../src/admin/usecases/managed-profiles.ts";
import { createSessionMiddleware, requireAuth } from "../../src/auth/session.ts";
import type { SessionEnv, SessionUser } from "../../src/auth/session.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Database;
const now = new Date("2026-12-19T00:00:00Z");

const sessionUser = (row: typeof users.$inferSelect): SessionUser => row;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    {
      id: "admin",
      name: "管理者",
      email: "a@example.com",
      publicId: "admin0000001",
      isAdmin: true,
    },
    {
      id: "other",
      name: "別の管理者",
      email: "o@example.com",
      publicId: "other0000001",
      isAdmin: true,
    },
    { id: "member", name: "利用者", email: "m@example.com", publicId: "member000001" },
  ]);
});

/** ログイン中のユーザーを userId とする、切り替えのミドルウェアと管理の API を載せたアプリ。 */
async function appAs(userId: string) {
  const [row] = await db.select().from(users).where(eq(users.id, userId));
  if (!row) {
    throw new Error(`ユーザー ${userId} が無い`);
  }
  const getSession = async () => ({
    user: sessionUser(row),
    session: {
      id: "s1",
      token: "t1",
      userId,
      expiresAt: new Date("2030-01-01"),
      createdAt: now,
      updatedAt: now,
      ipAddress: null,
      userAgent: null,
    },
  });
  return new Hono<SessionEnv>()
    .use("/api/*", createSessionMiddleware({ getSession }))
    .use("/api/*", createActingProfileMiddleware({ db }))
    .get("/api/whoami", requireAuth, (c) =>
      c.json({ user: c.get("user").publicId, operator: c.get("operator")?.publicId ?? null }),
    )
    .route("/api/admin", createAdminRoutes({ db }));
}

async function createProfile(operatorId: string, name: string) {
  const profile = await createManagedProfile({ db, operatorId, input: { name, bio: "自己紹介" } });
  if (profile instanceof Error) {
    throw profile;
  }
  return profile;
}

describe("createManagedProfile / listManagedProfiles", () => {
  test("Google の連携を持たないプロフィールを作り、作った管理者の一覧にだけ出す", async () => {
    const profile = await createProfile("admin", "代理 1");
    expect(profile).toMatchObject({ name: "代理 1", bio: "自己紹介", suspendedAt: null });
    expect(profile.publicId).toMatch(/^[a-z0-9]{12}$/);

    const [row] = await db.select().from(users).where(eq(users.publicId, profile.publicId));
    expect(row).toMatchObject({ managedBy: "admin", isAdmin: false });
    expect(row?.nameSetAt).toBeInstanceOf(Date);
    expect(row?.email).toMatch(/@invalid$/);

    const mine = await listManagedProfiles({ db, operatorId: "admin" });
    expect(mine).toMatchObject({
      operator: { publicId: "admin0000001", name: "管理者" },
      profiles: [{ publicId: profile.publicId, name: "代理 1" }],
    });
    const others = await listManagedProfiles({ db, operatorId: "other" });
    expect(others).toMatchObject({ profiles: [] });
  });
});

describe("createActingProfileMiddleware", () => {
  test("ヘッダーが無ければ、ログイン中のユーザーのまま", async () => {
    const res = await (await appAs("admin")).request("/api/whoami");
    expect(await res.json()).toEqual({ user: "admin0000001", operator: null });
  });

  test("管理者は、自分が作った代理のプロフィールに切り替えられる", async () => {
    const profile = await createProfile("admin", "代理 1");
    const res = await (
      await appAs("admin")
    ).request("/api/whoami", {
      headers: { [ACTING_PROFILE_HEADER]: profile.publicId },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: profile.publicId, operator: "admin0000001" });
  });

  test("他の管理者のプロフィール・普通のユーザー・管理者でなくなった人には切り替えられない", async () => {
    const profile = await createProfile("other", "代理 2");
    const cases = [
      { userId: "admin", publicId: profile.publicId },
      { userId: "admin", publicId: "member000001" },
    ];
    for (const { userId, publicId } of cases) {
      const res = await (
        await appAs(userId)
      ).request("/api/whoami", {
        headers: { [ACTING_PROFILE_HEADER]: publicId },
      });
      expect(res.status).toBe(403);
      expect(res.headers.get(ACTING_PROFILE_REJECTED_HEADER)).toBe("1");
    }

    await db.update(users).set({ isAdmin: false }).where(eq(users.id, "other"));
    const res = await (
      await appAs("other")
    ).request("/api/whoami", {
      headers: { [ACTING_PROFILE_HEADER]: profile.publicId },
    });
    expect(res.status).toBe(403);
  });

  test("停止中のプロフィールには切り替えられない", async () => {
    const profile = await createProfile("admin", "代理 1");
    await db.update(users).set({ suspendedAt: now }).where(eq(users.publicId, profile.publicId));
    const res = await (
      await appAs("admin")
    ).request("/api/whoami", {
      headers: { [ACTING_PROFILE_HEADER]: profile.publicId },
    });
    expect(res.status).toBe(403);
  });
});

describe("/api/admin/profiles", () => {
  test("管理者は、代理のプロフィールに切り替えたままでも、プロフィールを作って一覧を読める", async () => {
    const app = await appAs("admin");
    const created = await app.request("/api/admin/profiles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "  代理 1  " }),
    });
    expect(created.status).toBe(201);
    const profile: unknown = await created.json();
    expect(profile).toMatchObject({ name: "代理 1", bio: null });

    const [row] = await db.select().from(users).where(eq(users.managedBy, "admin"));
    const list = await app.request("/api/admin/profiles", {
      headers: { [ACTING_PROFILE_HEADER]: row?.publicId ?? "" },
    });
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      operator: { publicId: "admin0000001" },
      profiles: [{ name: "代理 1" }],
    });
  });

  test("管理者でなければ 403、表示名が空なら 400", async () => {
    const member = await (await appAs("member")).request("/api/admin/profiles");
    expect(member.status).toBe(403);

    const invalid = await (
      await appAs("admin")
    ).request("/api/admin/profiles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: " " }),
    });
    expect(invalid.status).toBe(400);
  });
});
