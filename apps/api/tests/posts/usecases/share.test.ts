import { posts, postSimilarCacheItems, postSimilarCaches, songs, users } from "db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import type { Database } from "../../../src/lib/db.ts";
import { PostNotFoundError } from "../../../src/posts/errors.ts";
import {
  DEFAULT_LINK_PREVIEW,
  getLinkPreview,
  injectLinkPreview,
} from "../../../src/posts/link-preview.ts";
import { getSharedPost } from "../../../src/posts/usecases/get-shared-post.ts";
import { sharePost } from "../../../src/posts/usecases/share-post.ts";
import { setPostVisibility } from "../../../src/posts/usecases/update-post-visibility.ts";
import { createTestDb } from "../../helpers/db.ts";

let db: Database;
const createdAt = new Date("2026-11-01T00:00:00Z");
const HOUR = 60 * 60 * 1000;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "author", name: "投稿者", email: "a@example.com", publicId: "author000001" },
    { id: "other", name: "ほかの人", email: "b@example.com", publicId: "other0000001" },
  ]);
  await db.insert(songs).values({
    isrc: "JPAA00000001",
    appleSongId: "1",
    title: "曲",
    artistName: "歌手",
    artworkUrl: "https://example.com/{w}x{h}bb.jpg",
    fetchedAt: createdAt,
  });
  await db.insert(posts).values([
    {
      id: "post1",
      userId: "author",
      songIsrc: "JPAA00000001",
      content: "好きな曲",
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "similar1",
      userId: "other",
      songIsrc: "JPAA00000001",
      content: "近い感想",
      createdAt,
      updatedAt: createdAt,
    },
  ]);
});

const rowOf = async (postId: string) =>
  (await db.select().from(posts).where(eq(posts.id, postId)))[0];

describe("sharePost", () => {
  test("本人の投稿に共有済みの印を付け、2 回目は最初の日時を保つ", async () => {
    const first = new Date(createdAt.getTime() + HOUR);
    expect(await sharePost({ db, postId: "post1", userId: "author", now: first })).toEqual({
      id: "post1",
      visibility: "public",
      sharedAt: first.toISOString(),
    });
    const again = await sharePost({
      db,
      postId: "post1",
      userId: "author",
      now: new Date(first.getTime() + HOUR),
    });
    expect(again).toMatchObject({ sharedAt: first.toISOString() });
    expect((await rowOf("post1"))?.updatedAt).toEqual(createdAt);
  });

  test("非公開の投稿は、公開にしてから共有済みにする", async () => {
    await setPostVisibility({ db, postId: "post1", userId: "author", visibility: "private" });
    expect(await sharePost({ db, postId: "post1", userId: "author" })).toMatchObject({
      visibility: "public",
    });
  });

  test("他人の投稿や削除した投稿は共有できない", async () => {
    expect(await sharePost({ db, postId: "post1", userId: "other" })).toBeInstanceOf(
      PostNotFoundError,
    );
    await db.update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, "post1"));
    expect(await sharePost({ db, postId: "post1", userId: "author" })).toBeInstanceOf(
      PostNotFoundError,
    );
    expect((await rowOf("post1"))?.sharedAt).toBeNull();
  });
});

describe("setPostVisibility と共有済みの印", () => {
  test("非公開にすると印が消え、公開に戻しても消えたまま", async () => {
    await sharePost({ db, postId: "post1", userId: "author" });
    await setPostVisibility({ db, postId: "post1", userId: "author", visibility: "private" });
    expect((await rowOf("post1"))?.sharedAt).toBeNull();
    await setPostVisibility({ db, postId: "post1", userId: "author", visibility: "public" });
    expect((await rowOf("post1"))?.sharedAt).toBeNull();
    expect(await getSharedPost({ db, postId: "post1" })).toBeInstanceOf(PostNotFoundError);
  });
});

describe("getSharedPost", () => {
  const within = new Date(createdAt.getTime() + HOUR);

  const saveCache = async (ids: Array<string>) => {
    await db.insert(postSimilarCaches).values({
      postId: "post1",
      includeSameSong: 0,
      expiresAt: new Date(createdAt.getTime() + 24 * HOUR),
    });
    if (ids.length > 0) {
      await db.insert(postSimilarCacheItems).values(
        ids.map((similarPostId, rank) => ({
          postId: "post1",
          includeSameSong: 0,
          rank,
          similarPostId,
        })),
      );
    }
  };

  test("共有していない公開の投稿は見つからない扱いにする", async () => {
    expect(await getSharedPost({ db, postId: "post1", now: within })).toBeInstanceOf(
      PostNotFoundError,
    );
  });

  test("共有済みの投稿を返し、キャッシュが無ければ件数は null", async () => {
    await sharePost({ db, postId: "post1", userId: "author" });
    const result = await getSharedPost({ db, postId: "post1", now: within });
    expect(result).toMatchObject({
      post: { id: "post1", content: "好きな曲", likedByMe: false, author: { name: "投稿者" } },
      similarCount: null,
    });
  });

  test("閲覧期限の内でキャッシュがあれば、見せてよい似た感想の件数だけを返す", async () => {
    await sharePost({ db, postId: "post1", userId: "author" });
    await saveCache(["similar1"]);
    expect(await getSharedPost({ db, postId: "post1", now: within })).toMatchObject({
      similarCount: 1,
    });
    await db.update(posts).set({ visibility: "private" }).where(eq(posts.id, "similar1"));
    expect(await getSharedPost({ db, postId: "post1", now: within })).toMatchObject({
      similarCount: 0,
    });
  });

  test("投稿から 24 時間を過ぎたら、件数は null", async () => {
    await sharePost({ db, postId: "post1", userId: "author" });
    await saveCache(["similar1"]);
    const after = new Date(createdAt.getTime() + 25 * HOUR);
    expect(await getSharedPost({ db, postId: "post1", now: after })).toMatchObject({
      similarCount: null,
    });
  });

  test("非表示にされた投稿は見つからない扱いにする", async () => {
    await sharePost({ db, postId: "post1", userId: "author" });
    await db.update(posts).set({ hiddenAt: new Date() }).where(eq(posts.id, "post1"));
    expect(await getSharedPost({ db, postId: "post1" })).toBeInstanceOf(PostNotFoundError);
  });
});

describe("リンクプレビュー", () => {
  test("共有していない投稿や無い投稿には、共通のカードを出す", async () => {
    expect(await getLinkPreview({ db, postId: "post1" })).toEqual(DEFAULT_LINK_PREVIEW);
    expect(await getLinkPreview({ db, postId: "nothing" })).toEqual(DEFAULT_LINK_PREVIEW);
  });

  test("共有済みの投稿には、投稿主、曲、本文を出す。アートワークは出さない", async () => {
    await sharePost({ db, postId: "post1", userId: "author" });
    expect(await getLinkPreview({ db, postId: "post1" })).toEqual({
      title: "投稿者さんの感想 — 曲 / 歌手",
      description: "好きな曲",
    });
  });

  test("本文は 100 文字で切る", async () => {
    await db
      .update(posts)
      .set({ content: "あ".repeat(120) })
      .where(eq(posts.id, "post1"));
    await sharePost({ db, postId: "post1", userId: "author" });
    const preview = await getLinkPreview({ db, postId: "post1" });
    expect(preview).toMatchObject({ description: `${"あ".repeat(100)}…` });
  });

  test("index.html の title と description を置き換え、値をエスケープし、noindex を入れる", () => {
    const html = injectLinkPreview({
      html: '<html><head><meta name="description" content="old" />\n<title>Recoda</title>\n</head><body></body></html>',
      preview: { title: 'A "<b>"', description: "x & y" },
      url: "https://example.com/posts/post1",
    });
    expect(html).not.toContain("old");
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain("<title>A &quot;&lt;b&gt;&quot;</title>");
    expect(html).toContain('content="x &amp; y"');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('<meta name="twitter:card" content="summary" />');
    expect(html).toContain(
      '<meta property="og:image" content="https://example.com/recoda-icon.png" />',
    );
  });
});
