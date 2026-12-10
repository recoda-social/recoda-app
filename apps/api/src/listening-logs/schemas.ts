import { ISRC_LENGTH, listeningLogs, songs } from "db";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";
import { songOutput } from "../songs/schemas.ts";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseDateKeyMs(value: string): number | null {
  const [y, m, d] = DATE_KEY_PATTERN.test(value) ? value.split("-").map(Number) : [];
  if (!y || !m || !d) {
    return null;
  }
  // setUTCFullYear avoids Date.UTC's 1900-year offset for years 0001..0099.
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  return date.getUTCMonth() === m - 1 ? date.getTime() : null;
}

export const dateKeySchema = z
  .string()
  .regex(DATE_KEY_PATTERN, "日付は YYYY-MM-DD 形式で指定してください")
  .refine(
    (value) => !DATE_KEY_PATTERN.test(value) || parseDateKeyMs(value) !== null,
    "存在する日付を指定してください",
  );

const songInsert = createInsertSchema(songs, {
  isrc: (schema) => schema.length(ISRC_LENGTH).toUpperCase(),
});

export const createListeningLogInput = z.object({
  songId: songInsert.shape.appleSongId,
  isrc: songInsert.shape.isrc,
  listenedOn: dateKeySchema,
  dedupe: z.boolean().optional(),
});

export const listListeningLogsQuery = z
  .object({
    from: dateKeySchema,
    to: dateKeySchema,
  })
  .superRefine(({ from, to }, ctx) => {
    const fromMs = parseDateKeyMs(from);
    const toMs = parseDateKeyMs(to);
    if (fromMs === null || toMs === null) {
      return;
    }
    if (fromMs > toMs) {
      ctx.addIssue("from は to 以前の日付にしてください");
      return;
    }
    const diffDays = (toMs - fromMs) / (1000 * 60 * 60 * 24);
    if (diffDays > 62) {
      ctx.addIssue("取得範囲は最大 62 日間までです");
    }
  });

export const listeningLogOutput = createSelectSchema(listeningLogs)
  .pick({ id: true, listenedOn: true, createdAt: true })
  .extend({ song: songOutput });
