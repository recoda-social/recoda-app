import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { createTaggedError } from "errore";
import { postQuery, sharePostMutation } from "#/lib/posts";
import type { AuthorPostsPage } from "#/lib/profile";
import type { PostView } from "#/lib/posts";
import { errorOf } from "#/lib/query";
import { useAppToast } from "#/shell/AppToasts";

/** 共有シートを開けず、リンクのコピーにも失敗した。 */
class LinkDeliveryError extends createTaggedError({
  name: "LinkDeliveryError",
  message: "リンクを共有できませんでした",
}) {}

type Delivery = "shared" | "copied" | "cancelled";

/**
 * リンクを OS の共有シートで渡す。共有シートが無い環境では、クリップボードにコピーする。
 * 共有シートはユーザーの操作の直後にしか開けないので、この関数はクリックの処理の中で、何も待たずに呼ぶ。
 */
function deliverLink({ url, title }: { url: string; title: string }) {
  if (typeof navigator.share === "function") {
    return navigator.share({ url, title }).then(
      (): Delivery => "shared",
      (error: unknown): Delivery | LinkDeliveryError =>
        error instanceof DOMException && error.name === "AbortError"
          ? "cancelled"
          : new LinkDeliveryError({ cause: error }),
    );
  }
  return navigator.clipboard.writeText(url).then(
    (): Delivery => "copied",
    (error: unknown) => new LinkDeliveryError({ cause: error }),
  );
}

const shareTitle = (post: PostView) =>
  post.song?.title
    ? `${post.author.name}さんの「${post.song.title}」の感想`
    : `${post.author.name}さんの感想`;

/**
 * 投稿を共有する。共有済みの印を付ける API と、リンクを渡す操作を同時に始める。
 * 共有シートを開くにはユーザーの操作の直後である必要があり、API の応答を待てないからである。
 * 共有シートを途中で閉じても、共有済みのままにする（docs/adr/0028-share-gate-with-shared-at.md）。
 * 結果はトーストで知らせ、Promise は拒否しない。
 */
export function useSharePost() {
  const queryClient = useQueryClient();
  const { actions: toaster } = useAppToast();
  const mutation = useMutation({
    ...sharePostMutation,
    onSuccess: (shared, postId) => {
      queryClient.setQueryData(postQuery(postId).queryKey, (old) =>
        old ? { ...old, visibility: shared.visibility } : old,
      );
      // プロフィールの投稿一覧でも、非公開の印を外す。
      queryClient.setQueriesData<InfiniteData<AuthorPostsPage, string | null>>(
        { queryKey: ["users", "posts"] },
        (old) =>
          old && {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              posts: page.posts.map((post) =>
                post.id === postId ? { ...post, visibility: shared.visibility } : post,
              ),
            })),
          },
      );
    },
  });

  const share = async (post: PostView) => {
    const url = new URL(`/posts/${post.id}`, window.location.origin).toString();
    const delivering = deliverLink({ url, title: shareTitle(post) });
    const marking = errorOf(mutation.mutateAsync(post.id));
    const [delivered, marked] = await Promise.all([delivering, marking]);
    if (marked instanceof Error) {
      toaster.error(marked.message);
      return;
    }
    if (delivered instanceof Error) {
      toaster.error(delivered.message);
      return;
    }
    if (delivered === "copied") {
      toaster.success("リンクをコピーしました");
    }
  };

  return { share, isSharing: mutation.isPending };
}
