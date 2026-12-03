import type { PostVisibility } from "db/constants";
import type { Database } from "../../lib/db.ts";
import { PostNotFoundError } from "../errors.ts";
import { updatePostVisibility } from "../repository.ts";

/**
 * 本人の投稿を公開・非公開に切り替える。非公開にすると、本人以外のすべての画面（プロフィール、検索、似た感想）から消える。
 * 他人の投稿は、存在を明かさないように、無い投稿と同じく見つからない扱いにする。
 * 管理者が非表示にした投稿も切り替えられるが、非表示は解けない。
 */
export async function setPostVisibility({
  db,
  postId,
  userId,
  visibility,
}: {
  db: Database;
  postId: string;
  userId: string;
  visibility: PostVisibility;
}) {
  const updated = await updatePostVisibility({ db, postId, userId, visibility });
  if (updated instanceof Error) {
    return updated;
  }
  if (updated === null) {
    return new PostNotFoundError({ postId });
  }
  return updated;
}
