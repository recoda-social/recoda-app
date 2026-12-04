import { createTaggedError } from "errore";
import type { Me } from "#/lib/auth";
import { createCompoundContext } from "#/lib/compound";

type AuthState = {
  user: Me | null;
  isPending: boolean;
  /** ログアウトの失敗。SignOutButton が描く。 */
  signOutError: SignOutError | null;
};

type AuthActions = {
  signInWithGoogle: () => void;
  signOut: () => Promise<SignOutError | undefined>;
};

export class SignOutError extends createTaggedError({
  name: "SignOutError",
  message: "ログアウトできませんでした。もう一度試してください",
}) {}

type AuthMeta = Record<string, never>;

export type AuthContextValue = {
  state: AuthState;
  actions: AuthActions;
  meta: AuthMeta;
};

export const [AuthContext, useAuth] = createCompoundContext<AuthContextValue>(
  "useAuth は AuthProvider の中で使う",
);
