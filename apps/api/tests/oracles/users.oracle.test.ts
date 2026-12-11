/**
 * This oracle owns user profile management (`updateProfile`, `getMe`, `getProfile`,
 * `requireUserById`, `getProfileOfUser`, `toDisplayName`), account deletion (`deleteAccount`),
 * favorites replacement (`replaceFavoriteSongsOfUser`, `replaceFavoriteArtistsOfUser`,
 * `favorite-decoration`), `src/users/repository.ts`, and `src/users/schemas.ts`.
 */
import type { InArgs, InStatement, ResultSet, TransactionMode } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import {
  accounts,
  artists,
  FAVORITE_COMMENT_MAX,
  FAVORITE_LIMIT,
  favoriteArtists,
  favoriteSongs,
  likes,
  postEmbeddings,
  posts,
  sessions,
  songs,
  USER_BIO_MAX,
  USER_NAME_MAX,
  users,
} from "db";
import { EMBEDDING_DIMENSIONS } from "db/constants";
import { eq } from "drizzle-orm";
import fc from "fast-check";
import type { CatalogArtist, CatalogSong } from "../../src/lib/apple-music/catalog.ts";
import {
  AppleArtistNotFoundError,
  AppleSongNotFoundError,
} from "../../src/lib/apple-music/errors.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

const AUTHORITY =
  "apps/api/src/users/usecases/*; apps/api/src/users/repository.ts; apps/api/src/users/schemas.ts; apps/api/src/users/display-name.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: strict non-empty PATCH /api/me (rejecting {} and unknown keys), deletedAt guard on updateUser and softDeleteUser, trim-before-max validation, ISRC/ID validation, post-resolution artist canonical dedupe, and single-emoji flag/keycap precision.";

const SEEDS = [20_261_208];
const L_PROFILE = "U1 user profile CRUD, visibility, display name, and idempotent soft deletion";
const L_FAV = "U2 favorites ordering, decoration defaults, fetch caching, and duplicate errors";
const L_SCHEMA = "U3 users/schemas non-empty PATCH, trim-before-max, ISRC/ID, and isSingleEmoji";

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

const songCatalog = new Map<string, CatalogSong>([
  [
    "s1",
    {
      appleSongId: "s1",
      isrc: "JPAA00000001",
      title: "Song 1",
      artistName: "Artist 1",
      albumName: null,
      durationMs: null,
      artworkUrl: null,
      url: null,
      artistIds: [],
    },
  ],
  [
    "s2",
    {
      appleSongId: "s2",
      isrc: "JPAA00000002",
      title: "Song 2",
      artistName: "Artist 2",
      albumName: null,
      durationMs: null,
      artworkUrl: null,
      url: null,
      artistIds: [],
    },
  ],
  [
    "s1_alias",
    {
      appleSongId: "s1_alias",
      isrc: "JPAA00000001",
      title: "Song 1 Alias",
      artistName: "Artist 1",
      albumName: null,
      durationMs: null,
      artworkUrl: null,
      url: null,
      artistIds: [],
    },
  ],
]);

const artistCatalog = new Map<string, CatalogArtist>([
  ["a1", { id: "a1", name: "Artist 1", artworkUrl: null, url: null }],
  ["a2", { id: "a2", name: "Artist 2", artworkUrl: null, url: null }],
  ["a1_alias", { id: "a1", name: "Artist 1 Canonical", artworkUrl: null, url: null }],
]);

const T0 = new Date("2026-01-01T00:00:00Z");

// =====================================================================
// Property 1: Profile Lifecycle, Soft Delete Idempotency, Errors & DisplayName
// =====================================================================

type ProfileCaseId =
  | "patchNameAndBioVariants"
  | "patchSingleQueryAndDeletedUser"
  | "getProfileVisibilityAndSort"
  | "deleteAccountCascadesAndIdempotent"
  | "toDisplayNameBoundaries"
  | "profileDbAndOutputErrors";

const PROFILE_CASES: ReadonlyArray<ProfileCaseId> = [
  "patchNameAndBioVariants",
  "patchSingleQueryAndDeletedUser",
  "getProfileVisibilityAndSort",
  "deleteAccountCascadesAndIdempotent",
  "toDisplayNameBoundaries",
  "profileDbAndOutputErrors",
];

oracleProperty({
  id: "users/profile-and-account",
  owns: [
    "src/users/usecases/update-profile.ts#updateProfile",
    "src/users/usecases/get-me.ts#getMe",
    "src/users/usecases/get-profile.ts#getProfile",
    "src/users/usecases/get-profile.ts#requireUserById",
    "src/users/usecases/get-profile.ts#getProfileOfUser",
    "src/users/usecases/delete-account.ts#deleteAccount",
    "src/users/display-name.ts#toDisplayName",
    "src/users/repository.ts#findProfileByPublicId",
    "src/users/repository.ts#findUserById",
    "src/users/repository.ts#updateUser",
    "src/users/repository.ts#softDeleteUser",
  ],
  law: {
    statement:
      "updateProfile executes in a single RETURNING query respecting deletedAt, getProfile excludes email/id and hides suspended/deleted users while sorting favorites by position asc, deleteAccount clears PII/sessions/accounts/favorites/embeddings/likes preserving post updatedAt and initial deletedAt on repeat calls, and toDisplayName trims/slices to USER_NAME_MAX code points.",
    authority: AUTHORITY,
    limits: "Uses SQL execution spy and injected DB faults.",
  },
  histories: {
    enumerated: PROFILE_CASES.map((id) => ({ id })),
    states: [...PROFILE_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: ProfileCaseId }) => {
    switch (h.id) {
      case "patchNameAndBioVariants":
        return {
          afterName: { name: "New Name", bio: null, noInternalId: true },
          afterBio: { name: "New Name", bio: "My Bio" },
          afterBoth: { name: "Final", bio: "Updated" },
          afterClearBio: { name: "Final", bio: null },
          meOk: {
            name: "Final",
            bio: null,
            email: "u1@example.com",
            publicId: "pub1",
            image: "/u1.png",
            isAdmin: true,
          },
        };
      case "patchSingleQueryAndDeletedUser":
        return {
          queryCount: 1,
          deletedUpdateErr: "UserQueryError",
          deletedUpdateHasIdInCause: true,
          missingMeErr: "UserQueryError",
          missingMeHasIdInCause: true,
          missingProfileOfUserErr: "UserQueryError",
          meEmail: "u1@example.com",
          updatedImage: "/u1.png",
          updatedIsAdmin: true,
          hasPublicId: true,
        };
      case "getProfileVisibilityAndSort":
        return {
          songOrder: ["JPAA00000001", "JPAA00000002"],
          artistOrder: ["a2", "a1"],
          noEmail: true,
          profileName: "Alice",
          profileImage: "/u1.png",
          firstSongColor: "blue",
          firstArtistColor: "red",
          rawKeys: ["bio", "favoriteArtists", "favoriteSongs", "image", "name", "publicId"],
          rawSongKeys: ["color", "comment", "emoji", "song"],
          rawArtistKeys: ["artist", "color", "comment", "emoji"],
          suspendedErr: "UserNotFoundError",
          deletedErr: "UserNotFoundError",
          missingErr: "UserNotFoundError",
          missingIncludesPub: true,
          getProfileOfUserPublicId: "pub1",
        };
      case "deleteAccountCascadesAndIdempotent":
        return {
          res1Null: true,
          res2Null: true,
          nameAfter: "退会したユーザー",
          bioNull: true,
          imageNull: true,
          emailAfter: "deleted-leaver@invalid",
          deletedAtUnchanged: true,
          remainingFavSongs: 0,
          remainingFavArtists: 0,
          remainingAccounts: 0,
          remainingSessions: 0,
          remainingEmbeddings: 0,
          remainingLeaverLikes: 0,
          otherUserLikesKept: 2,
          otherPostLikesCount: 1,
          otherPostUpdatedAtUnchanged: true,
          pU2LikeCountKept: 2,
          pStaleLikeCountKept: 3,
          otherUserSessionKept: 1,
          otherUserFavSongsKept: 1,
          otherUserFavArtistsKept: 1,
          otherUserAccountsKept: 1,
          otherUserPostEmbeddingsKept: 1,
          profileErr: "UserNotFoundError",
        };
      case "toDisplayNameBoundaries":
        return {
          trimmed: "Alice",
          emptyFallback: "名前未設定",
          spacesFallback: "名前未設定",
          nullFallback: "名前未設定",
          undefFallback: "名前未設定",
          exactMaxEmojiLen: USER_NAME_MAX,
        };
      case "profileDbAndOutputErrors":
        return {
          findProfileFailCause: true,
          findUserFailCause: true,
          updateUserFailCause: true,
          updateProfileFailCause: true,
          getProfileOfUserFailCause: true,
          softDeleteFailCause: true,
          meOutputErr: "MeResponseError",
          meOutputHasCause: true,
          updateOutputErr: "MeResponseError",
          updateOutputHasCause: true,
          profileOutputErr: "ProfileOutputError",
          profileOutputHasPubAndCause: true,
        };
    }
  },
  driver: async (h: { id: ProfileCaseId }, observe) => {
    try {
      const [
        { toDisplayName },
        { findProfileByPublicId, updateUser },
        { deleteAccount },
        { getMe },
        { getProfile, getProfileOfUser, requireUserById },
        { updateProfile },
      ] = await Promise.all([
        import("../../src/users/display-name.ts"),
        import("../../src/users/repository.ts"),
        import("../../src/users/usecases/delete-account.ts"),
        import("../../src/users/usecases/get-me.ts"),
        import("../../src/users/usecases/get-profile.ts"),
        import("../../src/users/usecases/update-profile.ts"),
      ]);
      const db = await getCleanDb();
      await db.insert(users).values([
        {
          id: "u1",
          name: "Alice",
          email: "u1@example.com",
          publicId: "pub1",
          image: "/u1.png",
          isAdmin: true,
        },
        { id: "uSusp", name: "Susp", email: "s@example.com", publicId: "pubSusp", suspendedAt: T0 },
        { id: "uDel", name: "Del", email: "d@example.com", publicId: "pubDel", deletedAt: T0 },
      ]);

      if (h.id === "patchNameAndBioVariants") {
        const r1 = await updateProfile({ db, userId: "u1", input: { name: "New Name" } });
        const r2 = await updateProfile({ db, userId: "u1", input: { bio: "My Bio" } });
        const r3 = await updateProfile({
          db,
          userId: "u1",
          input: { name: "Final", bio: "Updated" },
        });
        const r4 = await updateProfile({ db, userId: "u1", input: { bio: null } });
        const me = await getMe({ db, userId: "u1" });
        observe("case", {
          afterName:
            r1 instanceof Error
              ? r1.name
              : { name: r1.name, bio: r1.bio, noInternalId: !("id" in r1) },
          afterBio: r2 instanceof Error ? r2.name : { name: r2.name, bio: r2.bio },
          afterBoth: r3 instanceof Error ? r3.name : { name: r3.name, bio: r3.bio },
          afterClearBio: r4 instanceof Error ? r4.name : { name: r4.name, bio: r4.bio },
          meOk:
            me instanceof Error
              ? me.name
              : {
                  name: me.name,
                  bio: me.bio,
                  email: me.email,
                  publicId: me.publicId,
                  image: me.image,
                  isAdmin: me.isAdmin,
                },
        });
        return;
      }

      if (h.id === "patchSingleQueryAndDeletedUser") {
        const client = db.$client;
        const origExecute = client.execute.bind(client);
        let queryCount = 0;
        client.execute = async (stmt: InStatement | string, args?: InArgs): Promise<ResultSet> => {
          queryCount += 1;
          return typeof stmt === "string" ? origExecute(stmt, args) : origExecute(stmt);
        };
        let updated: Awaited<ReturnType<typeof updateProfile>>;
        try {
          updated = await updateProfile({ db, userId: "u1", input: { name: "OneQuery" } });
        } finally {
          client.execute = origExecute;
        }
        const delRes = await updateProfile({ db, userId: "uDel", input: { name: "Nope" } });
        const missMe = await getMe({ db, userId: "missing" });
        const missProfile = await getProfileOfUser({ db, userId: "missing" });
        observe("case", {
          queryCount,
          deletedUpdateErr: delRes instanceof Error ? delRes.name : "ok",
          deletedUpdateHasIdInCause:
            delRes instanceof Error &&
            delRes.cause instanceof Error &&
            delRes.cause.message.includes("uDel"),
          missingMeErr: missMe instanceof Error ? missMe.name : "ok",
          missingMeHasIdInCause:
            missMe instanceof Error &&
            missMe.cause instanceof Error &&
            missMe.cause.message.includes("missing"),
          missingProfileOfUserErr: missProfile instanceof Error ? missProfile.name : "ok",
          meEmail: updated instanceof Error ? null : updated.email,
          updatedImage: updated instanceof Error ? null : updated.image,
          updatedIsAdmin: updated instanceof Error ? null : updated.isAdmin,
          hasPublicId: !(updated instanceof Error) && updated.publicId === "pub1",
        });
        return;
      }

      if (h.id === "getProfileVisibilityAndSort") {
        await db.insert(songs).values([
          { isrc: "JPAA00000001", appleSongId: "s1", fetchedAt: T0 },
          { isrc: "JPAA00000002", appleSongId: "s2", fetchedAt: T0 },
        ]);
        await db.insert(artists).values([
          { id: "a1", name: "Artist 1", fetchedAt: T0 },
          { id: "a2", name: "Artist 2", fetchedAt: T0 },
        ]);
        await db.insert(favoriteSongs).values([
          { userId: "u1", songIsrc: "JPAA00000002", position: 1 },
          {
            userId: "u1",
            songIsrc: "JPAA00000001",
            position: 0,
            comment: "c",
            emoji: "😀",
            color: "blue",
          },
        ]);
        await db.insert(favoriteArtists).values([
          { userId: "u1", artistId: "a1", position: 1 },
          { userId: "u1", artistId: "a2", position: 0, comment: "a", emoji: "🎸", color: "red" },
        ]);
        const raw = await findProfileByPublicId({ db, publicId: "pub1" });
        const p = await getProfile({ db, publicId: "pub1" });
        const byUser = await getProfileOfUser({ db, userId: "u1" });
        const susp = await getProfile({ db, publicId: "pubSusp" });
        const del = await getProfile({ db, publicId: "pubDel" });
        const miss = await getProfile({ db, publicId: "pubMissing" });
        observe("case", {
          songOrder: p instanceof Error ? [] : p.favoriteSongs.map((f) => f.song.isrc),
          artistOrder: p instanceof Error ? [] : p.favoriteArtists.map((f) => f.artist.id),
          noEmail: !(p instanceof Error) && !("email" in p) && !("id" in p),
          profileName: p instanceof Error ? null : p.name,
          profileImage: p instanceof Error ? null : p.image,
          firstSongColor: p instanceof Error ? null : (p.favoriteSongs[0]?.color ?? null),
          firstArtistColor: p instanceof Error ? null : (p.favoriteArtists[0]?.color ?? null),
          rawKeys: raw && !(raw instanceof Error) ? Object.keys(raw).sort() : [],
          rawSongKeys:
            raw && !(raw instanceof Error) && raw.favoriteSongs[0]
              ? Object.keys(raw.favoriteSongs[0]).sort()
              : [],
          rawArtistKeys:
            raw && !(raw instanceof Error) && raw.favoriteArtists[0]
              ? Object.keys(raw.favoriteArtists[0]).sort()
              : [],
          suspendedErr: susp instanceof Error ? susp.name : "ok",
          deletedErr: del instanceof Error ? del.name : "ok",
          missingErr: miss instanceof Error ? miss.name : "ok",
          missingIncludesPub: miss instanceof Error && miss.message.includes("pubMissing"),
          getProfileOfUserPublicId: byUser instanceof Error ? null : byUser.publicId,
        });
        return;
      }

      if (h.id === "deleteAccountCascadesAndIdempotent") {
        await db.insert(users).values({
          id: "leaver",
          name: "Leaver",
          email: "leaver@example.com",
          publicId: "pubLeaver",
          bio: "bye",
          image: "/icon.png",
        });
        await db.insert(songs).values({ isrc: "JPAA00000001", appleSongId: "s1", fetchedAt: T0 });
        await db.insert(artists).values({ id: "a1", name: "A1", fetchedAt: T0 });
        await db.insert(favoriteSongs).values([
          { userId: "leaver", songIsrc: "JPAA00000001", position: 0 },
          { userId: "u1", songIsrc: "JPAA00000001", position: 0 },
        ]);
        await db.insert(favoriteArtists).values([
          { userId: "leaver", artistId: "a1", position: 0 },
          { userId: "u1", artistId: "a1", position: 0 },
        ]);
        await db.insert(accounts).values([
          { id: "accL", accountId: "gL", providerId: "google", userId: "leaver", updatedAt: T0 },
          { id: "accU", accountId: "gU", providerId: "google", userId: "u1", updatedAt: T0 },
        ]);
        await db.insert(sessions).values([
          {
            id: "sesL",
            token: "tokL",
            userId: "leaver",
            expiresAt: new Date("2030-01-01"),
            updatedAt: T0,
          },
          {
            id: "sesU",
            token: "tokU",
            userId: "u1",
            expiresAt: new Date("2030-01-01"),
            updatedAt: T0,
          },
        ]);
        await db.insert(posts).values([
          { id: "pL", userId: "leaver", content: "mine", createdAt: T0, updatedAt: T0 },
          { id: "pU", userId: "u1", content: "theirs", likeCount: 2, createdAt: T0, updatedAt: T0 },
          {
            id: "pU2",
            userId: "u1",
            content: "other liked",
            likeCount: 2,
            createdAt: T0,
            updatedAt: T0,
          },
          {
            id: "pStale",
            userId: "u1",
            content: "no likes",
            likeCount: 3,
            createdAt: T0,
            updatedAt: T0,
          },
        ]);
        await db.insert(likes).values([
          { userId: "leaver", postId: "pU" },
          { userId: "u1", postId: "pU" },
          { userId: "u1", postId: "pU2" },
        ]);
        await db.insert(postEmbeddings).values([
          {
            postId: "pL",
            embedding: Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.1),
            norm: 1,
            model: "m",
          },
          {
            postId: "pU",
            embedding: Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.2),
            norm: 1,
            model: "m",
          },
        ]);

        const res1 = await deleteAccount({ db, userId: "leaver" });
        const [firstRow] = await db.select().from(users).where(eq(users.id, "leaver"));
        await new Promise<void>((r) => {
          setTimeout(r, 15);
        });
        const res2 = await deleteAccount({ db, userId: "leaver" });
        const [secondRow] = await db.select().from(users).where(eq(users.id, "leaver"));
        const [postU] = await db.select().from(posts).where(eq(posts.id, "pU"));
        const [postU2] = await db.select().from(posts).where(eq(posts.id, "pU2"));
        const [postStale] = await db.select().from(posts).where(eq(posts.id, "pStale"));
        const profAfter = await getProfile({ db, publicId: "pubLeaver" });

        observe("case", {
          res1Null: res1 === null,
          res2Null: res2 === null,
          nameAfter: secondRow?.name,
          bioNull: secondRow?.bio === null,
          imageNull: secondRow?.image === null,
          emailAfter: secondRow?.email,
          deletedAtUnchanged:
            firstRow?.deletedAt !== null &&
            secondRow?.deletedAt !== null &&
            firstRow?.deletedAt?.getTime() === secondRow?.deletedAt?.getTime(),
          remainingFavSongs: (
            await db.select().from(favoriteSongs).where(eq(favoriteSongs.userId, "leaver"))
          ).length,
          remainingFavArtists: (
            await db.select().from(favoriteArtists).where(eq(favoriteArtists.userId, "leaver"))
          ).length,
          remainingAccounts: (await db.select().from(accounts).where(eq(accounts.userId, "leaver")))
            .length,
          remainingSessions: (await db.select().from(sessions).where(eq(sessions.userId, "leaver")))
            .length,
          remainingEmbeddings: (
            await db.select().from(postEmbeddings).where(eq(postEmbeddings.postId, "pL"))
          ).length,
          remainingLeaverLikes: (await db.select().from(likes).where(eq(likes.userId, "leaver")))
            .length,
          otherUserLikesKept: (await db.select().from(likes).where(eq(likes.userId, "u1"))).length,
          otherPostLikesCount: postU?.likeCount,
          otherPostUpdatedAtUnchanged: postU?.updatedAt.getTime() === T0.getTime(),
          pU2LikeCountKept: postU2?.likeCount,
          pStaleLikeCountKept: postStale?.likeCount,
          otherUserSessionKept: (await db.select().from(sessions).where(eq(sessions.userId, "u1")))
            .length,
          otherUserFavSongsKept: (
            await db.select().from(favoriteSongs).where(eq(favoriteSongs.userId, "u1"))
          ).length,
          otherUserFavArtistsKept: (
            await db.select().from(favoriteArtists).where(eq(favoriteArtists.userId, "u1"))
          ).length,
          otherUserAccountsKept: (await db.select().from(accounts).where(eq(accounts.userId, "u1")))
            .length,
          otherUserPostEmbeddingsKept: (
            await db.select().from(postEmbeddings).where(eq(postEmbeddings.postId, "pU"))
          ).length,
          profileErr: profAfter instanceof Error ? profAfter.name : "ok",
        });
        return;
      }

      if (h.id === "toDisplayNameBoundaries") {
        const longEmoji = "😀".repeat(USER_NAME_MAX + 5);
        observe("case", {
          trimmed: toDisplayName("  Alice  "),
          emptyFallback: toDisplayName(""),
          spacesFallback: toDisplayName("   "),
          nullFallback: toDisplayName(null),
          undefFallback: toDisplayName(undefined),
          exactMaxEmojiLen: Array.from(toDisplayName(longEmoji)).length,
        });
        return;
      }

      // profileDbAndOutputErrors
      const boom = new Error("user db boom");
      const client = db.$client;
      const origExecute = client.execute.bind(client);
      const origBatch = client.batch.bind(client);
      let failQuery = false;
      client.execute = async (stmt: InStatement | string, args?: InArgs): Promise<ResultSet> => {
        if (failQuery) {
          throw boom;
        }
        return typeof stmt === "string" ? origExecute(stmt, args) : origExecute(stmt);
      };
      client.batch = async (
        stmts: Array<InStatement | [string, InArgs?]>,
        mode?: TransactionMode,
      ): Promise<Array<ResultSet>> => {
        if (failQuery) {
          throw boom;
        }
        return origBatch(stmts, mode);
      };
      try {
        failQuery = true;
        const fp = await getProfile({ db, publicId: "pub1" });
        const fu = await requireUserById({ db, userId: "u1" });
        const uu = await updateUser({ db, userId: "u1", values: { name: "X" } });
        const upErr = await updateProfile({ db, userId: "u1", input: { name: "X" } });
        const gpoErr = await getProfileOfUser({ db, userId: "u1" });
        const sd = await deleteAccount({ db, userId: "u1" });
        failQuery = false;

        await origExecute("PRAGMA ignore_check_constraints = ON");
        await origExecute({
          sql: "UPDATE users SET name = ? WHERE id = ?",
          args: ["n".repeat(USER_NAME_MAX + 10), "u1"],
        });
        await origExecute("PRAGMA ignore_check_constraints = OFF");
        const meErr = await getMe({ db, userId: "u1" });
        const upOutErr = await updateProfile({ db, userId: "u1", input: { bio: "x" } });
        await origExecute({ sql: "UPDATE users SET name = ? WHERE id = ?", args: ["Alice", "u1"] });
        await origExecute("PRAGMA ignore_check_constraints = ON");
        await origExecute({
          sql: "UPDATE users SET bio = ? WHERE id = ?",
          args: ["x".repeat(USER_BIO_MAX + 10), "u1"],
        });
        await origExecute("PRAGMA ignore_check_constraints = OFF");
        const profErr = await getProfile({ db, publicId: "pub1" });

        const hasBoom = (e: unknown) =>
          e instanceof Error &&
          (e.cause === boom || (e.cause instanceof Error && e.cause.cause === boom));

        observe("case", {
          findProfileFailCause: hasBoom(fp),
          findUserFailCause: hasBoom(fu),
          updateUserFailCause: hasBoom(uu),
          updateProfileFailCause: hasBoom(upErr),
          getProfileOfUserFailCause: hasBoom(gpoErr),
          softDeleteFailCause: hasBoom(sd),
          meOutputErr: meErr instanceof Error ? meErr.name : "ok",
          meOutputHasCause: meErr instanceof Error && meErr.cause !== undefined,
          updateOutputErr: upOutErr instanceof Error ? upOutErr.name : "ok",
          updateOutputHasCause: upOutErr instanceof Error && upOutErr.cause !== undefined,
          profileOutputErr: profErr instanceof Error ? profErr.name : "ok",
          profileOutputHasPubAndCause:
            profErr instanceof Error &&
            profErr.message.includes("pub1") &&
            profErr.cause !== undefined,
        });
      } finally {
        client.execute = origExecute;
        client.batch = origBatch;
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_PROFILE);
    }
    const obs = trace.find((o) => o.checkpoint === "case")?.value;
    if (!obs) {
      return violation("case", "missing case observation", L_PROFILE);
    }
    return differs("case", L_PROFILE, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "deleteAccount overwrites deletedAt on second call",
      law: L_PROFILE,
      history: { enumerated: "deleteAccountCascadesAndIdempotent" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "case"
            ? {
                checkpoint: "case",
                value: { ...(isObject(o.value) ? o.value : undefined), deletedAtUnchanged: false },
              }
            : o,
        ),
    },
  ],
});

// =====================================================================
// Property 2: Favorites Replacement & Decoration
// =====================================================================

type FavCaseId =
  | "songsOrderDecorationsAndCache"
  | "songsCanonicalDupPreservesExisting"
  | "songsFetchErrEmptyAndIsolation"
  | "artistsOrderDecorationsAndCache"
  | "artistsInputAndCanonicalDup"
  | "artistsFetchErrEmptyAndDbFaults";

const FAV_CASES: ReadonlyArray<FavCaseId> = [
  "songsOrderDecorationsAndCache",
  "songsCanonicalDupPreservesExisting",
  "songsFetchErrEmptyAndIsolation",
  "artistsOrderDecorationsAndCache",
  "artistsInputAndCanonicalDup",
  "artistsFetchErrEmptyAndDbFaults",
];

oracleProperty({
  id: "users/favorites",
  owns: [
    "src/users/usecases/replace-favorite-songs.ts#replaceFavoriteSongsOfUser",
    "src/users/usecases/replace-favorite-artists.ts#replaceFavoriteArtistsOfUser",
    "src/users/usecases/favorite-decoration.ts#decorationOf",
    "src/users/usecases/favorite-decoration.ts#findDuplicateByKey",
    "src/users/repository.ts#replaceFavoriteSongs",
    "src/users/repository.ts#replaceFavoriteArtists",
  ],
  law: {
    statement:
      "replaceFavoriteSongsOfUser and replaceFavoriteArtistsOfUser preserve item order, default missing decorations to null, skip fetching cached rows, reject duplicate ISRC or artist IDs (both pre- and post-canonical resolution) without wiping existing favorites, clear on [], isolate users, and convert DB faults to UserQueryError.",
    authority: AUTHORITY,
    limits: "Uses stubbed fetchSong/fetchArtist catalogs and DB batch failure injection.",
  },
  histories: {
    enumerated: FAV_CASES.map((id) => ({ id })),
    states: [...FAV_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: FavCaseId }) => {
    switch (h.id) {
      case "songsOrderDecorationsAndCache":
        return {
          fetch1: ["s2", "s1"],
          songsOut: [
            { isrc: "JPAA00000002", comment: "great", emoji: "😀", color: "blue" },
            { isrc: "JPAA00000001", comment: null, emoji: null, color: null },
          ],
          fetch2: [],
          decDefaults: { comment: null, emoji: null, color: null },
        };
      case "songsCanonicalDupPreservesExisting":
        return {
          errName: "DuplicateFavoriteSongError",
          errMentionsIsrc: true,
          keptIsrcs: ["JPAA00000001"],
          findDupFound: "x2",
          findDupNone: true,
        };
      case "songsFetchErrEmptyAndIsolation":
        return {
          fetchErrName: "AppleSongNotFoundError",
          u1ClearedLen: 0,
          u2KeptLen: 1,
          dbErrName: "UserQueryError",
          dbErrHasCause: true,
        };
      case "artistsOrderDecorationsAndCache":
        return {
          fetch1: ["a2", "a1"],
          artistsOut: [
            { id: "a2", comment: "love", emoji: "🎸", color: "red" },
            { id: "a1", comment: null, emoji: null, color: null },
          ],
          fetch2: [],
        };
      case "artistsInputAndCanonicalDup":
        return {
          inputDupErr: "DuplicateFavoriteArtistError",
          inputDupFetchCount: 0,
          inputDupMentionsId: true,
          canonicalDupErr: "DuplicateFavoriteArtistError",
          canonicalDupMentionsId: true,
          keptIds: ["a2"],
        };
      case "artistsFetchErrEmptyAndDbFaults":
        return {
          fetchErrName: "AppleArtistNotFoundError",
          u1ClearedLen: 0,
          u2KeptLen: 1,
          dbErrName: "UserQueryError",
          dbErrHasCause: true,
        };
    }
  },
  driver: async (h: { id: FavCaseId }, observe) => {
    try {
      const [
        { replaceFavoriteArtistsInput, replaceFavoriteSongsInput },
        { decorationOf, findDuplicateByKey },
        { replaceFavoriteArtistsOfUser },
        { replaceFavoriteSongsOfUser },
      ] = await Promise.all([
        import("../../src/users/schemas.ts"),
        import("../../src/users/usecases/favorite-decoration.ts"),
        import("../../src/users/usecases/replace-favorite-artists.ts"),
        import("../../src/users/usecases/replace-favorite-songs.ts"),
      ]);
      type RawFavSongItem = {
        songId: string;
        isrc: string;
        comment?: string | null;
        emoji?: string | null;
        color?: string | null;
      };
      type RawFavArtistItem = {
        artistId: string;
        comment?: string | null;
        emoji?: string | null;
        color?: string | null;
      };
      const songInput = (items: Array<RawFavSongItem>) =>
        replaceFavoriteSongsInput.parse({ items });
      const artistInput = (items: Array<RawFavArtistItem>) =>
        replaceFavoriteArtistsInput.parse({ items });
      const db = await getCleanDb();
      await db.insert(users).values([
        { id: "u1", name: "Alice", email: "u1@example.com", publicId: "pub1" },
        { id: "u2", name: "Bob", email: "u2@example.com", publicId: "pub2" },
      ]);

      const makeSongFetcher = () => {
        const calls: Array<string> = [];
        return {
          calls,
          fetchSong: async (id: string) => {
            calls.push(id);
            return songCatalog.get(id) ?? new AppleSongNotFoundError({ songId: id });
          },
        };
      };
      const makeArtistFetcher = () => {
        const calls: Array<string> = [];
        return {
          calls,
          fetchArtist: async (id: string) => {
            calls.push(id);
            return artistCatalog.get(id) ?? new AppleArtistNotFoundError({ artistId: id });
          },
        };
      };

      if (h.id === "songsOrderDecorationsAndCache") {
        const f1 = makeSongFetcher();
        const r1 = await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f1.fetchSong,
          userId: "u1",
          input: songInput([
            { songId: "s2", isrc: "JPAA00000002", comment: "great", emoji: "😀", color: "blue" },
            { songId: "s1", isrc: "JPAA00000001" },
          ]),
        });
        const f2 = makeSongFetcher();
        await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f2.fetchSong,
          userId: "u1",
          input: songInput([{ songId: "s1", isrc: "JPAA00000001" }]),
        });
        observe("fav", {
          fetch1: f1.calls,
          songsOut:
            r1 instanceof Error
              ? []
              : r1.favoriteSongs.map((s) => ({
                  isrc: s.song.isrc,
                  comment: s.comment,
                  emoji: s.emoji,
                  color: s.color,
                })),
          fetch2: f2.calls,
          decDefaults: decorationOf({ comment: undefined, emoji: undefined, color: undefined }),
        });
        return;
      }

      if (h.id === "songsCanonicalDupPreservesExisting") {
        const f1 = makeSongFetcher();
        await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f1.fetchSong,
          userId: "u1",
          input: songInput([{ songId: "s1", isrc: "JPAA00000001" }]),
        });
        const dup = await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f1.fetchSong,
          userId: "u1",
          input: songInput([
            { songId: "s1", isrc: "JPAA00000001" },
            { songId: "s1_alias", isrc: "JPAA99999999" },
          ]),
        });
        const kept = await db
          .select({ isrc: favoriteSongs.songIsrc })
          .from(favoriteSongs)
          .where(eq(favoriteSongs.userId, "u1"));
        const dHit = findDuplicateByKey(
          [
            { id: "x1", k: "a" },
            { id: "x2", k: "a" },
          ],
          (x) => x.k,
        );
        const dMiss = findDuplicateByKey(
          [
            { id: "x1", k: "a" },
            { id: "x2", k: "b" },
          ],
          (x) => x.k,
        );
        observe("fav", {
          errName: dup instanceof Error ? dup.name : "ok",
          errMentionsIsrc: dup instanceof Error && dup.message.includes("JPAA00000001"),
          keptIsrcs: kept.map((r) => r.isrc),
          findDupFound: dHit?.id ?? null,
          findDupNone: dMiss === undefined,
        });
        return;
      }

      if (h.id === "songsFetchErrEmptyAndIsolation") {
        const f = makeSongFetcher();
        await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f.fetchSong,
          userId: "u1",
          input: songInput([{ songId: "s1", isrc: "JPAA00000001" }]),
        });
        await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f.fetchSong,
          userId: "u2",
          input: songInput([{ songId: "s1", isrc: "JPAA00000001" }]),
        });
        const fetchErr = await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f.fetchSong,
          userId: "u1",
          input: songInput([{ songId: "missing", isrc: "JPAA99999999" }]),
        });
        await replaceFavoriteSongsOfUser({
          db,
          fetchSong: f.fetchSong,
          userId: "u1",
          input: songInput([]),
        });
        const u1Rows = await db.select().from(favoriteSongs).where(eq(favoriteSongs.userId, "u1"));
        const u2Rows = await db.select().from(favoriteSongs).where(eq(favoriteSongs.userId, "u2"));

        const client = db.$client;
        const origBatch = client.batch.bind(client);
        const boom = new Error("batch boom");
        client.batch = async () => {
          throw boom;
        };
        let dbErr: unknown;
        try {
          dbErr = await replaceFavoriteSongsOfUser({
            db,
            fetchSong: f.fetchSong,
            userId: "u1",
            input: songInput([{ songId: "s1", isrc: "JPAA00000001" }]),
          });
        } finally {
          client.batch = origBatch;
        }
        observe("fav", {
          fetchErrName: fetchErr instanceof Error ? fetchErr.name : "ok",
          u1ClearedLen: u1Rows.length,
          u2KeptLen: u2Rows.length,
          dbErrName: dbErr instanceof Error ? dbErr.name : "ok",
          dbErrHasCause: dbErr instanceof Error && dbErr.cause === boom,
        });
        return;
      }

      if (h.id === "artistsOrderDecorationsAndCache") {
        const f1 = makeArtistFetcher();
        const r1 = await replaceFavoriteArtistsOfUser({
          db,
          fetchArtist: f1.fetchArtist,
          userId: "u1",
          input: artistInput([
            { artistId: "a2", comment: "love", emoji: "🎸", color: "red" },
            { artistId: "a1" },
          ]),
        });
        const f2 = makeArtistFetcher();
        await replaceFavoriteArtistsOfUser({
          db,
          fetchArtist: f2.fetchArtist,
          userId: "u1",
          input: artistInput([{ artistId: "a1" }]),
        });
        observe("fav", {
          fetch1: f1.calls,
          artistsOut:
            r1 instanceof Error
              ? []
              : r1.favoriteArtists.map((a) => ({
                  id: a.artist.id,
                  comment: a.comment,
                  emoji: a.emoji,
                  color: a.color,
                })),
          fetch2: f2.calls,
        });
        return;
      }

      if (h.id === "artistsInputAndCanonicalDup") {
        const f0 = makeArtistFetcher();
        await replaceFavoriteArtistsOfUser({
          db,
          fetchArtist: f0.fetchArtist,
          userId: "u1",
          input: artistInput([{ artistId: "a2" }]),
        });
        const f1 = makeArtistFetcher();
        const inputDup = await replaceFavoriteArtistsOfUser({
          db,
          fetchArtist: f1.fetchArtist,
          userId: "u1",
          input: artistInput([{ artistId: "a1" }, { artistId: "a1" }]),
        });
        const f2 = makeArtistFetcher();
        const canonicalDup = await replaceFavoriteArtistsOfUser({
          db,
          fetchArtist: f2.fetchArtist,
          userId: "u1",
          input: artistInput([{ artistId: "a1" }, { artistId: "a1_alias" }]),
        });
        const kept = await db
          .select({ id: favoriteArtists.artistId })
          .from(favoriteArtists)
          .where(eq(favoriteArtists.userId, "u1"));
        observe("fav", {
          inputDupErr: inputDup instanceof Error ? inputDup.name : "ok",
          inputDupFetchCount: f1.calls.length,
          inputDupMentionsId: inputDup instanceof Error && inputDup.message.includes("a1"),
          canonicalDupErr: canonicalDup instanceof Error ? canonicalDup.name : "ok",
          canonicalDupMentionsId:
            canonicalDup instanceof Error && canonicalDup.message.includes("a1"),
          keptIds: kept.map((r) => r.id),
        });
        return;
      }

      // artistsFetchErrEmptyAndDbFaults
      const fa = makeArtistFetcher();
      await replaceFavoriteArtistsOfUser({
        db,
        fetchArtist: fa.fetchArtist,
        userId: "u1",
        input: artistInput([{ artistId: "a1" }]),
      });
      await replaceFavoriteArtistsOfUser({
        db,
        fetchArtist: fa.fetchArtist,
        userId: "u2",
        input: artistInput([{ artistId: "a1" }]),
      });
      const fetchErr = await replaceFavoriteArtistsOfUser({
        db,
        fetchArtist: fa.fetchArtist,
        userId: "u1",
        input: artistInput([{ artistId: "missing" }]),
      });
      await replaceFavoriteArtistsOfUser({
        db,
        fetchArtist: fa.fetchArtist,
        userId: "u1",
        input: artistInput([]),
      });
      const u1Rows = await db
        .select()
        .from(favoriteArtists)
        .where(eq(favoriteArtists.userId, "u1"));
      const u2Rows = await db
        .select()
        .from(favoriteArtists)
        .where(eq(favoriteArtists.userId, "u2"));

      const client = db.$client;
      const origBatch = client.batch.bind(client);
      const boom = new Error("artist batch boom");
      client.batch = async () => {
        throw boom;
      };
      let dbErr: unknown;
      try {
        dbErr = await replaceFavoriteArtistsOfUser({
          db,
          fetchArtist: fa.fetchArtist,
          userId: "u1",
          input: artistInput([{ artistId: "a1" }]),
        });
      } finally {
        client.batch = origBatch;
      }
      observe("fav", {
        fetchErrName: fetchErr instanceof Error ? fetchErr.name : "ok",
        u1ClearedLen: u1Rows.length,
        u2KeptLen: u2Rows.length,
        dbErrName: dbErr instanceof Error ? dbErr.name : "ok",
        dbErrHasCause: dbErr instanceof Error && dbErr.cause === boom,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_FAV);
    }
    const obs = trace.find((o) => o.checkpoint === "fav")?.value;
    if (!obs) {
      return violation("fav", "missing fav observation", L_FAV);
    }
    return differs("fav", L_FAV, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "replaceFavoriteArtistsOfUser fails with UserQueryError on canonical duplicate",
      law: L_FAV,
      history: { enumerated: "artistsInputAndCanonicalDup" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "fav"
            ? {
                checkpoint: "fav",
                value: {
                  ...(isObject(o.value) ? o.value : undefined),
                  canonicalDupErr: "UserQueryError",
                  canonicalDupMentionsId: false,
                },
              }
            : o,
        ),
    },
  ],
});

// =====================================================================
// Property 3: users/schemas Validation & Single-Emoji Rules
// =====================================================================

type UserSchemaCaseId =
  | "updateProfileNonEmptyStrictAndTrimBeforeMax"
  | "favoriteSongsAndArtistsIdIsrcAndComment"
  | "singleEmojiBoundaries"
  | "outputSchemasStripInternalFields";

const USER_SCHEMA_CASES: ReadonlyArray<UserSchemaCaseId> = [
  "updateProfileNonEmptyStrictAndTrimBeforeMax",
  "favoriteSongsAndArtistsIdIsrcAndComment",
  "singleEmojiBoundaries",
  "outputSchemasStripInternalFields",
];

oracleProperty({
  id: "users/schemas",
  owns: ["src/users/schemas.ts"],
  law: {
    statement:
      "updateProfileInput rejects {} and unknown keys while trimming before max length; favorite schemas validate trimmed IDs, 12-char uppercased ISRC, comment trim-before-max, FAVORITE_LIMIT, and exact single emoji graphemes.",
    authority: AUTHORITY,
    limits: "Enumerates every boundary and emoji grapheme form.",
  },
  histories: {
    enumerated: USER_SCHEMA_CASES.map((id) => ({ id })),
    states: [...USER_SCHEMA_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: UserSchemaCaseId }, observe) => {
    try {
      const {
        meSchema,
        profileOutput,
        replaceFavoriteArtistsInput,
        replaceFavoriteSongsInput,
        updateProfileInput,
      } = await import("../../src/users/schemas.ts");

      if (h.id === "updateProfileNonEmptyStrictAndTrimBeforeMax") {
        const rejectsEmpty = !updateProfileInput.safeParse({}).success;
        const rejectsUnknown = !updateProfileInput.safeParse({ name: "Alice", extra: 1 }).success;
        const rejectsUnknownOnly = !updateProfileInput.safeParse({ nickname: "Alice" }).success;
        const rejectsBlankNameWithBio = !updateProfileInput.safeParse({ name: "   ", bio: "ok" })
          .success;
        const acceptsNameOnly = updateProfileInput.safeParse({
          name: ` ${"a".repeat(USER_NAME_MAX)} `,
        });
        const rejectsOverName = !updateProfileInput.safeParse({
          name: "a".repeat(USER_NAME_MAX + 1),
        }).success;
        const acceptsBioOnly = updateProfileInput.safeParse({
          bio: ` ${"b".repeat(USER_BIO_MAX)} `,
        });
        const acceptsBioBlankToNull = updateProfileInput.safeParse({ bio: "   " });
        const acceptsBioNull = updateProfileInput.safeParse({ bio: null });
        const rejectsOverBio = !updateProfileInput.safeParse({ bio: "b".repeat(USER_BIO_MAX + 1) })
          .success;

        observe("schema", {
          ok:
            rejectsEmpty &&
            rejectsUnknown &&
            rejectsUnknownOnly &&
            rejectsBlankNameWithBio &&
            acceptsNameOnly.success &&
            acceptsNameOnly.data.name === "a".repeat(USER_NAME_MAX) &&
            rejectsOverName &&
            acceptsBioOnly.success &&
            acceptsBioOnly.data.bio === "b".repeat(USER_BIO_MAX) &&
            acceptsBioBlankToNull.success &&
            acceptsBioBlankToNull.data.bio === null &&
            acceptsBioNull.success &&
            acceptsBioNull.data.bio === null &&
            rejectsOverBio,
        });
        return;
      }

      if (h.id === "favoriteSongsAndArtistsIdIsrcAndComment") {
        const songValid = replaceFavoriteSongsInput.safeParse({
          items: [
            {
              songId: " 123 ",
              isrc: " jpaa00000001 ",
              comment: ` ${"c".repeat(FAVORITE_COMMENT_MAX)} `,
              emoji: "😀",
              color: "blue",
            },
            { songId: "456", isrc: "JPAA00000002", comment: "   " },
          ],
        });
        const songBads = [
          { items: [{ songId: "", isrc: "JPAA00000001" }] },
          { items: [{ songId: "   ", isrc: "JPAA00000001" }] },
          { items: [{ songId: "1", isrc: "short" }] },
          { items: [{ songId: "1", isrc: "JPAA000000012" }] },
          {
            items: [
              { songId: "1", isrc: "JPAA00000001", comment: "c".repeat(FAVORITE_COMMENT_MAX + 1) },
            ],
          },
          {
            items: Array.from({ length: FAVORITE_LIMIT + 1 }, () => ({
              songId: "1",
              isrc: "JPAA00000001",
            })),
          },
        ];
        const artValid = replaceFavoriteArtistsInput.safeParse({
          items: [
            {
              artistId: " a1 ",
              comment: ` ${"c".repeat(FAVORITE_COMMENT_MAX)} `,
              emoji: "🎸",
              color: "teal",
            },
          ],
        });
        const artBads = [
          { items: [{ artistId: "" }] },
          { items: [{ artistId: "   " }] },
          { items: [{ artistId: "a1", comment: "c".repeat(FAVORITE_COMMENT_MAX + 1) }] },
          { items: Array.from({ length: FAVORITE_LIMIT + 1 }, () => ({ artistId: "a1" })) },
        ];
        observe("schema", {
          ok:
            songValid.success &&
            songValid.data.items[0]?.songId === "123" &&
            songValid.data.items[0]?.isrc === "JPAA00000001" &&
            songValid.data.items[0]?.comment === "c".repeat(FAVORITE_COMMENT_MAX) &&
            songValid.data.items[0]?.emoji === "😀" &&
            songValid.data.items[0]?.color === "blue" &&
            songValid.data.items[1]?.comment === null &&
            songBads.every((b) => !replaceFavoriteSongsInput.safeParse(b).success) &&
            artValid.success &&
            artValid.data.items[0]?.artistId === "a1" &&
            artValid.data.items[0]?.emoji === "🎸" &&
            artValid.data.items[0]?.color === "teal" &&
            artBads.every((b) => !replaceFavoriteArtistsInput.safeParse(b).success),
        });
        return;
      }

      if (h.id === "singleEmojiBoundaries") {
        const goodEmojis = ["😀", "👍🏽", "👨‍👩‍👧‍👦", "🇯🇵", "1️⃣", "#️⃣", "*️⃣", "❤️", "🎸"];
        const badEmojis = ["🇯", "🇺🇸🇯🇵", "😀😀", "a", "1", "#", "*", "", "   "];
        const songOk = goodEmojis.every(
          (emoji) =>
            replaceFavoriteSongsInput.safeParse({
              items: [{ songId: "1", isrc: "JPAA00000001", emoji }],
            }).success,
        );
        const songBad = badEmojis.every(
          (emoji) =>
            !replaceFavoriteSongsInput.safeParse({
              items: [{ songId: "1", isrc: "JPAA00000001", emoji }],
            }).success,
        );
        const artOk = goodEmojis.every(
          (emoji) =>
            replaceFavoriteArtistsInput.safeParse({ items: [{ artistId: "a1", emoji }] }).success,
        );
        const artBad = badEmojis.every(
          (emoji) =>
            !replaceFavoriteArtistsInput.safeParse({ items: [{ artistId: "a1", emoji }] }).success,
        );
        observe("schema", { ok: songOk && songBad && artOk && artBad });
        return;
      }

      // outputSchemasStripInternalFields
      const me = meSchema.safeParse({
        id: "internal",
        name: "Alice",
        email: "a@example.com",
        image: "/a.png",
        publicId: "pub1",
        bio: "hello",
        isAdmin: true,
        deletedAt: new Date(),
      });
      const prof = profileOutput.safeParse({
        id: "internal",
        email: "secret@example.com",
        publicId: "pub1",
        name: "Alice",
        bio: "hello",
        image: "/a.png",
        favoriteSongs: [],
        favoriteArtists: [],
      });
      observe("schema", {
        ok:
          me.success &&
          me.data.name === "Alice" &&
          me.data.email === "a@example.com" &&
          me.data.image === "/a.png" &&
          me.data.publicId === "pub1" &&
          me.data.bio === "hello" &&
          me.data.isAdmin === true &&
          !("id" in me.data) &&
          !("deletedAt" in me.data) &&
          prof.success &&
          prof.data.publicId === "pub1" &&
          prof.data.name === "Alice" &&
          prof.data.bio === "hello" &&
          prof.data.image === "/a.png" &&
          !("id" in prof.data) &&
          !("email" in prof.data),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_SCHEMA);
    }
    const obs = trace.find((o) => o.checkpoint === "schema")?.value;
    if (!obs) {
      return violation("schema", "missing schema observation", L_SCHEMA);
    }
    return differs("schema", L_SCHEMA, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "updateProfileInput wrongly accepts empty patch {}",
      law: L_SCHEMA,
      history: { enumerated: "updateProfileNonEmptyStrictAndTrimBeforeMax" },
      corrupt: () => [{ checkpoint: "schema", value: { ok: false } }],
    },
  ],
});

// Keep fast-check randomized sanity property for random display names too
oracleProperty({
  id: "users/display-name-property",
  owns: ["src/users/display-name.ts#toDisplayName"],
  law: {
    statement:
      "For any string/null/undefined input, toDisplayName returns non-empty trimmed string with code-point length in [1, USER_NAME_MAX], matching '名前未設定' iff trimmed input is empty.",
    authority: AUTHORITY,
    limits: "Arbitrary unicode/surrogate strings up to length 80.",
  },
  histories: {
    arbitrary: fc.record({
      raw: fc.oneof(
        fc.constant(null),
        fc.constant(undefined),
        fc.constant("   "),
        fc.string({ maxLength: 80 }),
        fc.string({ unit: fc.constantFrom("😀", "あ", " ", "A"), maxLength: 70 }),
      ),
    }),
    states: ["empty fallback", "trimmed short", "clamped at USER_NAME_MAX"],
    runs: 50,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "empty fallback",
        enters: ["empty fallback"],
        build: () => ({ raw: "   " }),
      },
      {
        name: "trimmed short",
        enters: ["trimmed short"],
        build: () => ({ raw: "  Alice  " }),
      },
      {
        name: "clamped emoji length",
        enters: ["clamped at USER_NAME_MAX"],
        build: () => ({ raw: "😀".repeat(USER_NAME_MAX + 3) }),
      },
    ],
  },
  reached: (h) => {
    const cp = Array.from((h.raw ?? "").trim());
    if (cp.length === 0) {
      return ["empty fallback"];
    }
    if (cp.length <= USER_NAME_MAX) {
      return ["trimmed short"];
    }
    return ["clamped at USER_NAME_MAX"];
  },
  model: (h: { raw: string | null | undefined }) => {
    const cp = Array.from((h.raw ?? "").trim());
    return { value: cp.length === 0 ? "名前未設定" : cp.slice(0, USER_NAME_MAX).join("") };
  },
  driver: async (h: { raw: string | null | undefined }, observe) => {
    try {
      const { toDisplayName } = await import("../../src/users/display-name.ts");
      observe("out", { value: toDisplayName(h.raw) });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_PROFILE);
    }
    const obs = trace.find((o) => o.checkpoint === "out")?.value;
    if (!obs) {
      return violation("out", "missing out observation", L_PROFILE);
    }
    return differs("out", L_PROFILE, obs, owed) ?? pass;
  },
});
