import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "#/auth/AuthContext";
import { ChatWorkspace } from "#/chat/ChatWorkspace";
import { Landing } from "#/landing/Landing";
import { inlineTextStyle } from "#/design/inline-text-style";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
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
    return <Landing />;
  }

  return <ChatWorkspace user={state.user} />;
}
