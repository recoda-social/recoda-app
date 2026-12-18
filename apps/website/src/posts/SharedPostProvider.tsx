import type { ReactNode } from "react";
import { useAuth } from "#/auth/AuthContext";
import { ApiNetworkError } from "#/lib/api";
import { SharedPostContext } from "./SharedPostContext";
import { useSharedPost } from "./use-shared-post";

/** ログインしていない人に見せる、共有済みの投稿の状態を配る。 */
export function SharedPostProvider({ postId, children }: { postId: string; children: ReactNode }) {
  const shared = useSharedPost(postId);
  const { actions: auth } = useAuth();
  const networkError =
    shared.isError && shared.error instanceof ApiNetworkError ? shared.error.message : null;

  return (
    <SharedPostContext
      value={{
        state: {
          post: shared.data?.post ?? null,
          similarCount: shared.data?.similarCount ?? null,
          isPending: shared.isPending,
          networkError,
          isUnavailable: shared.isError && networkError === null,
        },
        actions: {
          signIn: () => {
            auth.signInWithGoogle(`/posts/${postId}`);
          },
        },
        meta: { postId },
      }}
    >
      {children}
    </SharedPostContext>
  );
}
