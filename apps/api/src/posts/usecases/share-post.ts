import type { Database } from "../../lib/db.ts";
import { PostNotFoundError } from "../errors.ts";
import { markPostShared } from "../repository.ts";

/**
 * 本人の投稿を共有済みにする。非公開の投稿は公開にしてから共有済みにする（画面で投稿主に確かめてから呼ぶ）。
 * 他人の投稿は、存在を明かさないように、無い投稿と同じく見つからない扱いにする。
 */
export async function sharePost({
  db,
  postId,
  userId,
  now = new Date(),
}: {
  db: Database;
  postId: string;
  userId: string;
  now?: Date;
}) {
  const shared = await markPostShared({ db, postId, userId, now });
  if (shared instanceof Error) {
    return shared;
  }
  if (!shared?.sharedAt) {
    return new PostNotFoundError({ postId });
  }
  return { id: shared.id, visibility: shared.visibility, sharedAt: shared.sharedAt.toISOString() };
}
