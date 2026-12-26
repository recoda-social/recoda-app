import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "#/auth/AuthContext";
import { HistoryScreen } from "#/history/HistoryScreen";
import { prefetchOwnPosts } from "#/lib/route-prefetch";
import { inlineTextStyle } from "#/design/inline-text-style";

export const Route = createFileRoute("/history")({
  loader: ({ context }) => {
    void prefetchOwnPosts(context.queryClient);
  },
  component: HistoryRoute,
});

function HistoryRoute() {
  const { state } = useAuth();

  if (state.isPending) {
    return (
      <main
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          ...inlineTextStyle("footnote"),
          opacity: 0.7,
        }}
      >
        読み込み中…
      </main>
    );
  }

  if (!state.user) {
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
          <p style={{ margin: 0, ...inlineTextStyle("subheadline") }}>
            投稿履歴を表示するにはログインが必要です。
          </p>
          <Link to="/" style={inlineTextStyle("subheadline")}>
            トップページへ戻る
          </Link>
        </div>
      </main>
    );
  }

  return <HistoryScreen user={state.user} />;
}
