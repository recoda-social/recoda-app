import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AdminScreen } from "#/admin/AdminScreen";
import { useAuth } from "#/auth/AuthContext";
import { useProfileSwitch } from "#/profile-switch/ProfileSwitchContext";

export const Route = createFileRoute("/admin")({
  component: AdminRoute,
});

function Message({ children }: { children: ReactNode }) {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        textAlign: "center",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
        <p style={{ margin: 0, fontSize: 15 }}>{children}</p>
        <Link to="/" style={{ fontSize: 14 }}>
          トップページへ戻る
        </Link>
      </div>
    </main>
  );
}

function AdminRoute() {
  const { state } = useAuth();
  const { state: profileSwitch } = useProfileSwitch();

  if (state.isPending) {
    return (
      <main
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontSize: 14,
          opacity: 0.7,
        }}
      >
        読み込み中…
      </main>
    );
  }
  if (!state.user) {
    return <Message>管理ページを表示するにはログインが必要です。</Message>;
  }
  // 画面を出すかどうかだけを決める。権限は API の側で確かめる（ADR 0018）。
  if (!profileSwitch.isAvailable) {
    return <Message>このページは管理者だけが使えます。</Message>;
  }
  return <AdminScreen />;
}
