import { createTaggedError } from "errore";
import { Share } from "react-native";
import { API_BASE_URL } from "./config.ts";

export class SharePostError extends createTaggedError({
  name: "SharePostError",
  message: "共有に失敗しました",
}) {}

function buildSharedPostUrl(postId: string): string {
  return `${API_BASE_URL}/posts/${postId}`;
}

export async function sharePostNative({
  postId,
  songTitle,
  artistName,
}: {
  postId: string;
  songTitle: string | null | undefined;
  artistName: string | null | undefined;
}): Promise<"shared" | "dismissed" | SharePostError> {
  const url = buildSharedPostUrl(postId);
  const title = songTitle
    ? `${songTitle}${artistName ? ` / ${artistName}` : ""} の感想`
    : "recoda の投稿";
  const result = await Share.share({ message: `${title}\n${url}`, url }).catch(
    (error: unknown) => new SharePostError({ cause: error }),
  );
  if (result instanceof Error) {
    return result;
  }
  return result.action === Share.sharedAction ? "shared" : "dismissed";
}
