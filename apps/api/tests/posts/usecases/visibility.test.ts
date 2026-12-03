import { posts, users } from "db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import type { Database } from "../../../src/lib/db.ts";
import { PostNotFoundError } from "../../../src/posts/errors.ts";
import { deletePost } from "../../../src/posts/usecases/delete-post.ts";
import { getPost } from "../../../src/posts/usecases/get-post.ts";
import { setLike } from "../../../src/posts/usecases/like-post.ts";
import { listPostsByAuthor } from "../../../src/posts/usecases/list-posts-by-author.ts";
import { setPostVisibility } from "../../../src/posts/usecases/update-post-visibility.ts";
import { findVisiblePostAuthorId } from "../../../src/reports/repository.ts";
import { createTestDb } from "../../helpers/db.ts";

let db: Database;
const createdAt = new Date("2026-11-01T00:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "author", name: "投稿者", email: "a@example.com", publicId: "author000001" },
    { id: "other", name: "他人", email: "b@example.com", publicId: "other0000001" },
  ]);
  await db.insert(posts).values([
    { id: "post1", userId: "author", content: "公開の感想", createdAt, updatedAt: createdAt },
    {
      id: "post2",
      userId: "author",
      content: "非公開の感想",
      visibility: "private",
      createdAt: new Date(createdAt.getTime() - 1000),
      updatedAt: createdAt,
    },
  ]);
});

const idsOf = async (viewerId: string, before: { createdAt: Date; id: string } | null = null) => {
  const page = await listPostsByAuthor({ db, publicId: "author000001", viewerId, before });
  if (page instanceof Error) {
    throw page;
  }
  return page.posts.map((post) => post.id);
};

describe("投稿の公開範囲", () => {
  test("公開範囲を指定しない投稿は公開になる", async () => {
    const [post] = await db.select().from(posts).where(eq(posts.id, "post1"));
    expect(post?.visibility).toBe("public");
  });

  test("非公開の投稿は本人だけが読め、他人には見つからない扱いになる", async () => {
    expect(await getPost({ db, postId: "post2", viewerId: "other" })).toBeInstanceOf(
      PostNotFoundError,
    );
    expect(await getPost({ db, postId: "post2", viewerId: "author" })).toMatchObject({
      id: "post2",
      visibility: "private",
    });
  });

  test("プロフィールの一覧では、非公開の投稿は本人にだけ出る", async () => {
    expect(await idsOf("other")).toEqual(["post1"]);
    expect(await idsOf("author")).toEqual(["post1", "post2"]);
    // 続きを読むとき（cursor の条件と公開範囲の条件を両方付ける）も、同じく本人にだけ出る
    expect(await idsOf("author", { createdAt, id: "post1" })).toEqual(["post2"]);
    expect(await idsOf("other", { createdAt, id: "post1" })).toEqual([]);
  });

  test("他人は非公開の投稿にいいねできない。本人はできる", async () => {
    expect(await setLike({ db, userId: "other", postId: "post2", liked: true })).toBeInstanceOf(
      PostNotFoundError,
    );
    expect(await setLike({ db, userId: "author", postId: "post2", liked: true })).toEqual({
      likeCount: 1,
      likedByMe: true,
    });
  });

  test("他人は非公開の投稿を通報できない", async () => {
    expect(await findVisiblePostAuthorId({ db, postId: "post2" })).toBeNull();
    expect(await findVisiblePostAuthorId({ db, postId: "post1" })).toBe("author");
  });
});

describe("setPostVisibility", () => {
  test("本人は公開と非公開を切り替えられ、updated_at は変わらない", async () => {
    expect(
      await setPostVisibility({ db, postId: "post1", userId: "author", visibility: "private" }),
    ).toEqual({ id: "post1", visibility: "private" });
    expect(await getPost({ db, postId: "post1", viewerId: "other" })).toBeInstanceOf(
      PostNotFoundError,
    );

    expect(
      await setPostVisibility({ db, postId: "post1", userId: "author", visibility: "public" }),
    ).toEqual({ id: "post1", visibility: "public" });
    expect(await getPost({ db, postId: "post1", viewerId: "other" })).toMatchObject({
      id: "post1",
      visibility: "public",
    });

    const [post] = await db.select().from(posts).where(eq(posts.id, "post1"));
    expect(post?.updatedAt).toEqual(createdAt);
  });

  test("他人の投稿、削除済みの投稿、無い投稿は、見つからない扱いにする", async () => {
    expect(
      await setPostVisibility({ db, postId: "post1", userId: "other", visibility: "private" }),
    ).toBeInstanceOf(PostNotFoundError);
    const [post] = await db.select().from(posts).where(eq(posts.id, "post1"));
    expect(post?.visibility).toBe("public");

    await deletePost({ db, postId: "post1", userId: "author" });
    expect(
      await setPostVisibility({ db, postId: "post1", userId: "author", visibility: "private" }),
    ).toBeInstanceOf(PostNotFoundError);
    expect(
      await setPostVisibility({ db, postId: "nothing", userId: "author", visibility: "private" }),
    ).toBeInstanceOf(PostNotFoundError);
  });
});
