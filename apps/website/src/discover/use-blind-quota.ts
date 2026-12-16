import { useQuery, useQueryClient } from "@tanstack/react-query";
import { tryFn } from "errore";
import { useCallback, useRef, useState } from "react";
import { blindQuotaQuery, consumeBlindOpen } from "#/lib/posts";
import type { BlindQuotaView } from "#/lib/posts";

const GUEST_OPENED_KEY = "recoda:blind-guest-opened-post-id";

function readGuestOpenedPostId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const value = tryFn(() => window.localStorage.getItem(GUEST_OPENED_KEY));
  if (value instanceof Error || !value) {
    return null;
  }
  return value;
}

function writeGuestOpenedPostId(postId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  tryFn(() => {
    window.localStorage.setItem(GUEST_OPENED_KEY, postId);
  });
}

export type BlindGateKind = "signup" | "review";

/**
 * ブラインド CD の開封回数制限を管理するフック。
 * - 未ログイン: localStorage に 1 枚まで記録し、2 枚目以降はアカウント登録を促す。
 * - ログイン済: サーバーの当日残数（毎日 1 回 + 感想投稿ごとに +3 回）を取得・消費する。
 */
export function useBlindQuota({
  authenticated,
  authPending,
}: {
  authenticated: boolean;
  authPending: boolean;
}) {
  const queryClient = useQueryClient();
  const [guestOpenedPostId, setGuestOpenedPostId] = useState<string | null>(() =>
    readGuestOpenedPostId(),
  );
  const sessionOpenedIdsRef = useRef<Set<string>>(new Set());

  const quotaQuery = useQuery({
    ...blindQuotaQuery,
    enabled: authenticated,
    staleTime: 30_000,
  });

  const remaining: number | null = authPending
    ? null
    : authenticated
      ? (quotaQuery.data?.remaining ?? null)
      : guestOpenedPostId === null
        ? 1
        : 0;

  /** この投稿を開封できるか判定する。不可の場合は表示すべきゲートの種類を返す。 */
  const checkGate = useCallback(
    (postId: string): BlindGateKind | null => {
      if (!authenticated) {
        if (guestOpenedPostId !== null && guestOpenedPostId !== postId) {
          return "signup";
        }
        return null;
      }
      if (sessionOpenedIdsRef.current.has(postId)) {
        return null;
      }
      if (quotaQuery.data && quotaQuery.data.remaining <= 0) {
        return "review";
      }
      return null;
    },
    [authenticated, guestOpenedPostId, quotaQuery.data],
  );

  /**
   * 開封を記録する。
   * サーバーで残数不足（403 など）だった場合は `{ allowed: false, gate: "review" }` を返す。
   */
  const recordOpen = useCallback(
    async (
      postId: string,
    ): Promise<{ allowed: true } | { allowed: false; gate: BlindGateKind }> => {
      if (!authenticated) {
        if (guestOpenedPostId !== null && guestOpenedPostId !== postId) {
          return { allowed: false, gate: "signup" };
        }
        if (guestOpenedPostId === null) {
          setGuestOpenedPostId(postId);
          writeGuestOpenedPostId(postId);
        }
        return { allowed: true };
      }

      const result = await consumeBlindOpen(postId);
      if (result instanceof Error) {
        void queryClient.invalidateQueries({ queryKey: blindQuotaQuery.queryKey });
        return { allowed: false, gate: "review" };
      }

      sessionOpenedIdsRef.current.add(postId);
      queryClient.setQueryData<BlindQuotaView>(blindQuotaQuery.queryKey, result.quota);
      return { allowed: true };
    },
    [authenticated, guestOpenedPostId, queryClient],
  );

  const isQuotaLoaded = !authPending && (!authenticated || quotaQuery.data !== undefined);

  return {
    remaining,
    isQuotaLoaded,
    quota: quotaQuery.data ?? null,
    checkGate,
    recordOpen,
  };
}
