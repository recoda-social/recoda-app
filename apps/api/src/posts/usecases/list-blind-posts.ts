import type { Database } from "../../lib/db.ts";
import { findRandomPublicPosts } from "../repository.ts";
import { toPostView } from "./post-view.ts";
import type { PostView } from "./post-view.ts";

/**
 * ブラインドCDフィード向けに、曲つきの公開投稿をランダムに取得する。
 * 未ログイン（viewerId === null）でも利用でき、ログイン時は likedByMe を反映する。
 */
export async function listBlindPosts({
  db,
  viewerId,
  limit,
  excludeIds,
}: {
  db: Database;
  viewerId: string | null;
  limit: number;
  excludeIds: ReadonlyArray<string>;
}) {
  const rows = await findRandomPublicPosts({ db, viewerId, limit, excludeIds });
  if (rows instanceof Error) {
    return rows;
  }

  const posts: Array<PostView> = [];
  for (const row of rows) {
    if (!row.song) {
      continue;
    }
    const view = toPostView(row);
    if (view instanceof Error) {
      return view;
    }
    posts.push(view);
  }
  return posts;
}
