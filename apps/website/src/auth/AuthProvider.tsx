import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { meQuery } from "#/lib/auth";
import { authClient } from "#/lib/auth-client";
import { usePreviewPlayer } from "#/songs/preview-player";
import { AuthContext, SignOutError } from "./AuthContext";

const EMPTY_META: Record<string, never> = {};

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const player = usePreviewPlayer();
  const me = useQuery(meQuery);

  const { close: closePlayer } = player.actions;

  const signInWithGoogle = useCallback((returnTo?: string) => {
    // 別のサイトへ飛ばされないように、「/」で始まり「//」で始まらないパスだけを戻り先にする。
    const callbackURL = returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
    void authClient.signIn.social({ provider: "google", callbackURL });
  }, []);

  const [signOutError, setSignOutError] = useState<SignOutError | null>(null);

  const signOut = useCallback(async () => {
    setSignOutError(null);
    const result = await authClient
      .signOut()
      .catch((error: unknown) => new SignOutError({ cause: error }));
    // better-auth の client は、失敗を例外ではなく { error } で返すこともある。
    const failure =
      result instanceof Error
        ? result
        : result.error
          ? new SignOutError({ cause: result.error })
          : null;
    if (failure) {
      setSignOutError(failure);
      return failure;
    }
    closePlayer();
    await queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
    await navigate({ to: "/" });
    return undefined;
  }, [closePlayer, navigate, queryClient]);

  const actions = useMemo(
    () => ({
      signInWithGoogle,
      signOut,
    }),
    [signInWithGoogle, signOut],
  );

  return (
    <AuthContext
      value={{
        state: {
          user: me.data ?? null,
          isPending: me.isPending,
          signOutError,
        },
        actions,
        meta: EMPTY_META,
      }}
    >
      {children}
    </AuthContext>
  );
}
