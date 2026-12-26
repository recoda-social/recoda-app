import { tryFn } from "errore";
import { useCallback, useState } from "react";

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

/**
 * 未ログインでのブラインド CD の開封を 1 枚までにするフック。2 枚目はアカウント登録を促す。
 * ログインしていれば、回数の制限は無い。
 */
export function useGuestGate({
  authenticated,
  authPending,
}: {
  authenticated: boolean;
  authPending: boolean;
}) {
  const [guestOpenedPostId, setGuestOpenedPostId] = useState<string | null>(() =>
    readGuestOpenedPostId(),
  );

  /** 未ログインで開封できる残りの枚数。ログインしているか、認証の確認中は null。 */
  const guestRemaining: number | null =
    authPending || authenticated ? null : guestOpenedPostId === null ? 1 : 0;

  /** この投稿の開封に、アカウント登録が必要か。 */
  const requiresSignup = useCallback(
    (postId: string): boolean =>
      !authenticated && guestOpenedPostId !== null && guestOpenedPostId !== postId,
    [authenticated, guestOpenedPostId],
  );

  /** 未ログインで開封した投稿を覚える。 */
  const recordOpen = useCallback(
    (postId: string): void => {
      if (authenticated || guestOpenedPostId !== null) {
        return;
      }
      setGuestOpenedPostId(postId);
      writeGuestOpenedPostId(postId);
    },
    [authenticated, guestOpenedPostId],
  );

  return { guestRemaining, requiresSignup, recordOpen };
}
