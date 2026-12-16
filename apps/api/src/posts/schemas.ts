import { ISRC_LENGTH, posts, users } from "db";
import { POST_CONTENT_MAX } from "db/constants";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";
import { dateKeySchema } from "../listening-logs/schemas.ts";
import { songOutput } from "../songs/schemas.ts";

// 検証の規則は drizzle のスキーマ（列の型、length）から作る。ここで足すのは、DB の CHECK 制約にあたる規則だけ。
const postInsert = createInsertSchema(posts, {
  content: () => z.string().trim().min(1).max(POST_CONTENT_MAX),
});

/** POST /api/posts の入力。曲は Apple Music の ID と ISRC だけを受け取る（曲名などは受け取らない）。visibility を省くと公開にする。 */
export const createPostInput = postInsert.pick({ content: true, visibility: true }).extend({
  songId: z.string().trim().min(1),
  isrc: z.string().trim().length(ISRC_LENGTH).toUpperCase(),
  listenedOn: dateKeySchema.optional(),
});

/** 投稿 1 件の応答。内部のユーザー ID や件数の列は含めない。 */
export const postOutput = createSelectSchema(posts)
  .pick({ id: true, content: true, visibility: true, createdAt: true })
  .extend({ song: songOutput });

/**
 * 他人に見せる投稿 1 件の応答。投稿者、公開範囲、いいねの件数、閲覧者がいいね済みかを含める。
 * 非公開の投稿は本人にしか返らないので、visibility が private なのは本人が読んだときだけである。
 */
export const postViewOutput = createSelectSchema(posts)
  .pick({ id: true, content: true, visibility: true, likeCount: true, createdAt: true })
  .extend({
    author: createSelectSchema(users).pick({ publicId: true, name: true, image: true }),
    song: songOutput.nullable(),
    likedByMe: z.boolean(),
  });

/**
 * 一覧の続きを読むための位置。最後の投稿の作成日時（epoch ミリ秒）と ID を「_」でつなぐ。
 * 作成日時が同じ投稿があっても、ID で順序が決まる。
 */
const cursorPattern = /^(\d+)_([a-z0-9]+)$/;
const MAX_DATE_MS = 8_640_000_000_000_000;

const postCursor = z
  .string()
  .regex(cursorPattern)
  .refine((value) => {
    const [, ms = ""] = cursorPattern.exec(value) ?? [];
    return Number(ms) <= MAX_DATE_MS;
  })
  .transform((value) => {
    const [, ms = "", id = ""] = cursorPattern.exec(value) ?? [];
    return { createdAt: new Date(Number(ms)), id };
  });

export const encodePostCursor = (post: { createdAt: Date; id: string }) =>
  `${post.createdAt.getTime()}_${post.id}`;

/** PATCH /api/posts/:id の入力。今は公開範囲だけを変えられる。 */
export const updatePostInput = createInsertSchema(posts).pick({ visibility: true }).required();

/** GET /api/posts/search のクエリ。q は探したい感想を表す短い言葉（投稿の本文と同じ長さまで）。 */
export const searchPostsQuery = z.object({ q: z.string().trim().min(1).max(POST_CONTENT_MAX) });

/** GET /api/posts/:id/similar のクエリ。初期値は、同じ曲の感想を除く（exclude）。 */
export const similarPostsQuery = z.object({
  sameSong: z.enum(["include", "exclude"]).default("exclude"),
});

/** GET /api/users/:publicId/posts のクエリ。 */
export const listPostsQuery = z.object({ cursor: postCursor.optional() });

/** GET /api/posts/blind のクエリ。未ログインでもランダムに公開感想を取得できる。 */
export const blindPostsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(8),
  exclude: z
    .string()
    .optional()
    .transform((value) =>
      value
        ? value
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean)
            .slice(0, 100)
        : [],
    ),
});
