import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { z } from "zod";

export const INTERNAL_ERROR = "処理に失敗しました。時間をおいて、もう一度試してください";

/**
 * JSON・クエリなどのリクエスト検証失敗を `{ error, issues }` (400) にそろえる共通バリデーター。
 */
export const validateInput = <Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
  error: string,
) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return c.json({ error, issues: result.error.issues }, 400);
    }
  });
