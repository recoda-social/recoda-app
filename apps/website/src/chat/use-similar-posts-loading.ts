import { useIsFetching } from "@tanstack/react-query";
import { similarPostsKey } from "#/lib/posts";

const NO_MATCH = ["posts", "similar", "（投稿なし）"];

/**
 * 投稿 postId に似た投稿を、まだ 1 度も受け取らずに読み込んでいる最中か。
 * SimilarPostsProvider が持つクエリの状態を、TanStack Query のキャッシュから読む。
 * 状態を effect で写さないので、SearchingNotes の音符は、読み込みが始まった描画からすぐに動く（#127）。
 * 受け取ったあとの読み込み直し（画面に戻ったときなど）では、音符を動かさない。
 */
export function useSimilarPostsLoading(postId: string | null): boolean {
  const fetching = useIsFetching({
    queryKey: postId === null ? NO_MATCH : similarPostsKey(postId),
    predicate: (query) => query.state.data === undefined,
  });
  return postId !== null && fetching > 0;
}
