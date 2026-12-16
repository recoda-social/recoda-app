import type { MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import type { SessionUser } from "../../auth/session.ts";
import { logWarning } from "../log.ts";
import { RateLimitCheckError } from "./errors.ts";

/** cloudflare.config.ts で宣言した回数制限のバインディング。 */
export type Limiter =
  | "WRITE_RATE_LIMIT"
  | "LIKE_RATE_LIMIT"
  | "READ_RATE_LIMIT"
  | "DRAFT_ASSIST_RATE_LIMIT";

type RateLimitBinding = {
  limit: (input: { key: string }) => Promise<{ success: boolean }>;
};

export type RateLimits = Record<Limiter, RateLimitBinding>;

export type RateLimitFactory = (
  limiter: Limiter,
) => MiddlewareHandler<{ Variables: { user: SessionUser } }>;

/**
 * 指定の回数制限を確認し、上限内なら true を返す。
 * 回数制限の仕組みが失敗したときは、ログに残して通す（フェイルオープン）。
 */
export async function checkRateLimit({
  rateLimits,
  limiter,
  key,
}: {
  rateLimits: RateLimits;
  limiter: Limiter;
  key: string;
}): Promise<boolean> {
  const outcome = await rateLimits[limiter]
    .limit({ key })
    .catch((error: unknown) => new RateLimitCheckError({ limiter, cause: error }));
  if (outcome instanceof Error) {
    logWarning(outcome.message, outcome.cause);
    return true;
  }
  return outcome.success;
}

/**
 * ユーザーごと（未ログイン時は IP ごと）に回数を制限する。上限を超えたら 429 を返す。
 * 回数制限の仕組みが失敗したときは、ログに残して通す（回数制限のために API を止めない）。
 */
export const createRateLimit =
  (rateLimits: RateLimits): RateLimitFactory =>
  (limiter) =>
    createMiddleware<{ Variables: { user: SessionUser } }>(async (c, next) => {
      const user = c.get("user") as SessionUser | null | undefined;
      const key = user?.id ?? `ip:${c.req.header("cf-connecting-ip")?.trim() || "anonymous"}`;
      const allowed = await checkRateLimit({
        rateLimits,
        limiter,
        key,
      });
      if (!allowed) {
        return c.json(
          { error: "操作が多すぎます。1 分ほど待ってから、もう一度試してください" },
          429,
        );
      }
      return next();
    });
