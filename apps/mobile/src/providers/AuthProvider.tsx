import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Me } from "app-core";
import { createCompoundContext } from "compound";
import { createTaggedError } from "errore";
import { AppleAuthenticationScope, isAvailableAsync, signInAsync } from "expo-apple-authentication";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { authClient } from "@/lib/auth-client.ts";
import { haptics } from "@/lib/haptics.ts";
import { meQuery, updateProfileMutation } from "@/lib/queries.ts";
import { fromMutateAsync } from "@/lib/query.ts";

class SignInError extends createTaggedError({
  name: "SignInError",
  message: "ログインできませんでした。もう一度お試しください",
}) {}

class SignOutError extends createTaggedError({
  name: "SignOutError",
  message: "ログアウトできませんでした",
}) {}

type AuthState = {
  user: Me | null;
  isLoading: boolean;
  isSigningIn: boolean;
  /** ログインの状態を読めなかったときのメッセージ。 */
  loadError: string | null;
  error: string | null;
  appleSignInAvailable: boolean;
};

type AuthActions = {
  signInWithGoogle: () => void;
  signInWithApple: () => void;
  setDisplayName: (name: string) => void;
  signOut: () => void;
  clearError: () => void;
  retryLoad: () => void;
};

type AuthContextValue = {
  state: AuthState;
  actions: AuthActions;
  meta: Record<string, never>;
};

const [AuthContext, useAuth] = createCompoundContext<AuthContextValue>(
  "useAuth は AuthProvider の中で使ってください",
);

export { useAuth };

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery(meQuery);
  const updateProfile = useMutation(updateProfileMutation);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  const user = me.data ?? null;

  useEffect(() => {
    if (Platform.OS !== "ios") {
      return;
    }
    let cancelled = false;
    void isAvailableAsync()
      .then((available) => {
        if (!cancelled) {
          setAppleAvailable(available);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAppleAvailable(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signInWithGoogle = () => {
    setError(null);
    setIsSigningIn(true);
    void authClient.signIn
      .social({
        provider: "google",
        callbackURL: "/",
      })
      .then(async (res) => {
        if (res.error) {
          setError(res.error.message ?? new SignInError().message);
          haptics.error();
          return;
        }
        haptics.success();
        await queryClient.invalidateQueries({ queryKey: ["me"] });
      })
      .catch((error_: unknown) => {
        const err = new SignInError({ cause: error_ });
        setError(err.message);
        haptics.error();
      })
      .finally(() => {
        setIsSigningIn(false);
      });
  };

  const signInWithApple = () => {
    setError(null);
    setIsSigningIn(true);
    void signInAsync({
      requestedScopes: [AppleAuthenticationScope.FULL_NAME, AppleAuthenticationScope.EMAIL],
    })
      .then(async (credential) => {
        if (!credential.identityToken) {
          setError(new SignInError().message);
          haptics.error();
          return;
        }
        const res = await authClient.signIn.social({
          provider: "apple",
          idToken: {
            token: credential.identityToken,
          },
        });
        if (res.error) {
          setError(res.error.message ?? new SignInError().message);
          haptics.error();
          return;
        }
        haptics.success();
        await queryClient.invalidateQueries({ queryKey: ["me"] });
      })
      .catch((error_: unknown) => {
        const code =
          typeof error_ === "object" && error_ !== null && "code" in error_ ? error_.code : null;
        if (code === "ERR_REQUEST_CANCELED") {
          return;
        }
        setError(new SignInError({ cause: error_ }).message);
        haptics.error();
      })
      .finally(() => {
        setIsSigningIn(false);
      });
  };

  const setDisplayName = (name: string) => {
    setError(null);
    void fromMutateAsync(updateProfile.mutateAsync({ name: name.trim() })).then(async (result) => {
      if (result instanceof Error) {
        setError(result.message);
        haptics.error();
        return;
      }
      haptics.success();
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    });
  };

  const signOut = () => {
    setError(null);
    void authClient
      .signOut()
      .then(async (res) => {
        if (res.error) {
          setError(res.error.message ?? new SignOutError().message);
          return;
        }
        await queryClient.cancelQueries({ queryKey: meQuery.queryKey });
        // ここでルートの guard が切り替わる。ほかのキャッシュは app/(app) のレイアウトが消す。
        queryClient.setQueryData(meQuery.queryKey, null);
      })
      .catch((error_: unknown) => {
        setError(new SignOutError({ cause: error_ }).message);
      });
  };

  return (
    <AuthContext
      value={{
        state: {
          user,
          isLoading: me.isPending,
          isSigningIn,
          loadError: me.data === undefined ? (me.error?.message ?? null) : null,
          error,
          appleSignInAvailable: appleAvailable,
        },
        actions: {
          signInWithGoogle,
          signInWithApple,
          setDisplayName,
          signOut,
          clearError: () => setError(null),
          retryLoad: () => void me.refetch(),
        },
        meta: {},
      }}
    >
      {children}
    </AuthContext>
  );
}
