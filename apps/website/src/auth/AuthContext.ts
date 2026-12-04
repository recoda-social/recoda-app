import type { Me } from "#/lib/auth";
import { createCompoundContext } from "#/lib/compound";

type AuthState = {
  user: Me | null;
  isPending: boolean;
};

type AuthActions = {
  signInWithGoogle: () => void;
  signOut: () => Promise<void>;
};

type AuthMeta = Record<string, never>;

export type AuthContextValue = {
  state: AuthState;
  actions: AuthActions;
  meta: AuthMeta;
};

export const [AuthContext, useAuth] = createCompoundContext<AuthContextValue>(
  "useAuth は AuthProvider の中で使う",
);
