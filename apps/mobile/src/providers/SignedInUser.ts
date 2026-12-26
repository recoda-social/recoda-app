import type { Me } from "app-core";
import { createCompoundContext } from "compound";

type SignedInUserContextValue = {
  state: { user: Me };
  actions: Record<string, never>;
  meta: Record<string, never>;
};

/** ログイン中のユーザー。app/(app) の下の画面は、ログインしていることを前提にこれを読む。 */
export const [SignedInUserContext, useSignedInUser] =
  createCompoundContext<SignedInUserContextValue>(
    "useSignedInUser は app/(app) の下の画面で使ってください",
  );
