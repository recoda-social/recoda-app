import { SIMILAR_CACHE_TTL_MS } from "db/constants";
import type { Database } from "../../lib/db.ts";
import { PostNotFoundError } from "../errors.ts";
import {
  findSharedPost,
  findValidSimilarCache,
  findVisiblePostsByIds,
  NO_VIEWER,
} from "../repository.ts";
import { toPostView } from "./post-view.ts";

/**
 * 未ログインの人に、共有済みの投稿を 1 件返す。
 * 似た感想は本文を返さず、件数だけを返す（似た感想に出るほかのユーザーは共有を選んでいないため）。
 * 件数は、閲覧期限（投稿から 24 時間）の内で、既定の版（同じ曲を除く）のキャッシュがあるときだけ返し、
 * それ以外は null にする。未ログインの閲覧では、類似検索を新たに実行しない（docs/adr/0028-share-gate-with-shared-at.md）。
 */
export async function getSharedPost({
  db,
  postId,
  now = new Date(),
}: {
  db: Database;
  postId: string;
  now?: Date;
}) {
  const row = await findSharedPost({ db, postId });
  if (row instanceof Error) {
    return row;
  }
  if (!row) {
    return new PostNotFoundError({ postId });
  }
  const post = toPostView(row);
  if (post instanceof Error) {
    return post;
  }

  const expiresAt = new Date(row.createdAt.getTime() + SIMILAR_CACHE_TTL_MS);
  if (now >= expiresAt) {
    return { post, similarCount: null };
  }
  const cached = await findValidSimilarCache({ db, postId, includeSameSong: false, now });
  if (cached instanceof Error) {
    return cached;
  }
  if (!cached) {
    return { post, similarCount: null };
  }
  // 保存した後に非公開・削除になった投稿は数えない。
  const visible = await findVisiblePostsByIds({ db, ids: cached.postIds, viewerId: NO_VIEWER });
  if (visible instanceof Error) {
    return visible;
  }
  return { post, similarCount: visible.length };
}
