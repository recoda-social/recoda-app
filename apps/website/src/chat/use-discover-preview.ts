import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { blindPostsPreviewQuery } from "#/lib/posts";
import type { PostView } from "#/lib/posts";

/** チャットの案内に並べる、ほかの人の公開された感想を、曲のあるものから最大 count 件返す。読み込み中と失敗のときは空。 */
export function useDiscoverPreview(count: number): ReadonlyArray<PostView> {
  const { data } = useQuery(blindPostsPreviewQuery);
  // React Compiler が data と count の変わったときだけ作り直すので、useEnvelopeCovers の effect は毎回やり直しにならない。
  return (data?.posts ?? []).filter((post) => post.song !== null).slice(0, count);
}

/**
 * 封筒の 3D 画像を作る処理は three を読み込んで重いので、チャットを開いたあとで読み込む。
 * 読み込みに失敗したら null を返し、白紙の封筒を見せたままにする。
 */
async function loadCoverUrl(post: PostView): Promise<string | null> {
  const snapshot = await import("#/discover/blind-cd-snapshot").catch(() => null);
  if (!snapshot) {
    return null;
  }
  return snapshot.getCachedBlindCdSnapshot(post.id) ?? snapshot.renderBlindCdSnapshot(post);
}

/** 感想ごとの封筒の画像の URL を、感想の id から引けるように返す。画像ができるまでは入っていない。 */
export function useEnvelopeCovers(posts: ReadonlyArray<PostView>): ReadonlyMap<string, string> {
  const [covers, setCovers] = useState<ReadonlyMap<string, string>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    for (const post of posts) {
      void loadCoverUrl(post).then((url) => {
        if (cancelled || !url) {
          return;
        }
        // 同じ画像なら状態を変えず、描き直しを起こさない。
        setCovers((prev) => (prev.get(post.id) === url ? prev : new Map(prev).set(post.id, url)));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [posts]);

  return covers;
}
