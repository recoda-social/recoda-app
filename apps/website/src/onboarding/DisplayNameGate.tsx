import type { ReactNode } from "react";
import { useAuth } from "#/auth/AuthContext";
import { DisplayNameSetup } from "./DisplayNameSetup";

/**
 * ログイン中のユーザーが表示名をまだ決めていなければ（nameSetAt が null）、表示名を決める画面を出す。
 * 決めた後と未ログインのときは、children をそのまま出す。
 */
export function DisplayNameGate({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  if (state.user && state.user.nameSetAt === null) {
    return <DisplayNameSetup />;
  }
  return children;
}
