import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "#/auth/AuthContext";
import { prefetchPost } from "#/lib/route-prefetch";
import { PostDetailScreen } from "#/posts/PostDetailScreen";
import { SharedPostScreen } from "#/posts/SharedPostScreen";
import { inlineTextStyle } from "#/design/inline-text-style";

export const Route = createFileRoute("/posts/$postId")({
  loader: ({ context, params }) => {
    void prefetchPost(context.queryClient, params.postId);
  },
  component: PostDetailRoute,
});

function PostDetailRoute() {
  const { postId } = Route.useParams();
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

  // ログインしていない人には、共有済みの投稿だけを見せる（docs/adr/0028-share-gate-with-shared-at.md）。
  if (!state.user) {
    return <SharedPostScreen postId={postId} />;
  }

  return <PostDetailScreen postId={postId} />;
}
