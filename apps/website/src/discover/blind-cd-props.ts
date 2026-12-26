import { metadataToBlindCDProps } from "app-core/blind-cd-asset";
import type { BlindCDProps } from "app-core/blind-cd-asset";
import { formatDurationMs, postToBlindCDMetadata } from "app-core/blind-cd";
import type { PostView } from "#/lib/posts";

export { formatDurationMs };

export function postToBlindCDProps(
  post: PostView,
  jacketImg: HTMLImageElement | null = null,
): BlindCDProps<HTMLImageElement> {
  return metadataToBlindCDProps(postToBlindCDMetadata(post), jacketImg);
}
