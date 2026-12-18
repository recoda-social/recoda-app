import {
  FAVORITE_COMMENT_MAX,
  FAVORITE_LIMIT,
  ISRC_LENGTH,
  USER_BIO_MAX,
  USER_NAME_MAX,
  favoriteArtists,
  favoriteSongs,
  users,
} from "db";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";
import { artistOutput } from "../artists/schemas.ts";
import { songOutput } from "../songs/schemas.ts";

/**
 * GET /api/me が返す項目。users の列の型から作る。
 * pick に無い列（内部 ID、利用停止・退会の日時など）は、parse したときに取り除かれる。
 */
export const meSchema = createSelectSchema(users).pick({
  name: true,
  email: true,
  image: true,
  publicId: true,
  bio: true,
  isAdmin: true,
  // NULL なら、登録後にまだ表示名を決めていない。website は表示名を決める画面を出す。
  nameSetAt: true,
});

/** 表示名と自己紹介の入力。代理のプロフィールを作る入力（admin/schemas.ts）でも使う。 */
export const profileFields = createInsertSchema(users, {
  name: () => z.string().trim().min(1).max(USER_NAME_MAX),
  bio: () =>
    z
      .string()
      .trim()
      .max(USER_BIO_MAX)
      .transform((value) => value || null)
      .nullable()
      .optional(),
}).pick({ name: true, bio: true });

/** PATCH /api/me の入力。name または bio のどちらか 1 項目以上を必須とし、未知キーを拒否する。自己紹介を空にすると NULL にする。 */
export const updateProfileInput = z.union([
  profileFields.strict(),
  profileFields.required({ bio: true }).partial({ name: true }).strict(),
]);

const graphemes = new Intl.Segmenter("ja");

/** 絵文字が 1 つだけか。国旗は 2 文字ペア、キーキャップ絵文字（1️⃣ 等）、結合絵文字を含めて 1 グラフェムを 1 つと数える。 */
const isSingleEmoji = (value: string) =>
  Array.from(graphemes.segment(value)).length === 1 &&
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}$|[#*0-9]\uFE0F?\u20E3$)/u.test(value);

const favoriteCommentSchema = () =>
  z
    .string()
    .trim()
    .max(FAVORITE_COMMENT_MAX)
    .transform((value) => value || null)
    .nullable()
    .optional();

const favoriteSongInsert = createInsertSchema(favoriteSongs, {
  comment: favoriteCommentSchema,
  emoji: (schema) => schema.refine(isSingleEmoji, "絵文字は 1 つだけ選べます"),
});

const favoriteArtistInsert = createInsertSchema(favoriteArtists, {
  comment: favoriteCommentSchema,
  emoji: (schema) => schema.refine(isSingleEmoji, "絵文字は 1 つだけ選べます"),
});

/** PUT /api/me/favorite-artists の入力。配列の順がそのまま並び順になる。 */
export const replaceFavoriteArtistsInput = z.object({
  items: z
    .array(
      favoriteArtistInsert
        .pick({ comment: true, emoji: true, color: true })
        .extend({ artistId: z.string().trim().min(1) }),
    )
    .max(FAVORITE_LIMIT),
});

/** PUT /api/me/favorite-songs の入力。配列の順がそのまま並び順になる。 */
export const replaceFavoriteSongsInput = z.object({
  items: z
    .array(
      favoriteSongInsert.pick({ comment: true, emoji: true, color: true }).extend({
        songId: z.string().trim().min(1),
        isrc: z.string().trim().length(ISRC_LENGTH).toUpperCase(),
      }),
    )
    .max(FAVORITE_LIMIT),
});

const favoriteOutput = createSelectSchema(favoriteSongs).pick({
  comment: true,
  emoji: true,
  color: true,
});

/** GET /api/users/:publicId が返すプロフィール。メールアドレスや内部 ID は含めない。 */
export const profileOutput = createSelectSchema(users)
  .pick({ publicId: true, name: true, bio: true, image: true })
  .extend({
    favoriteSongs: z.array(favoriteOutput.extend({ song: songOutput })),
    favoriteArtists: z.array(
      createSelectSchema(favoriteArtists)
        .pick({ comment: true, emoji: true, color: true })
        .extend({ artist: artistOutput }),
    ),
  });
