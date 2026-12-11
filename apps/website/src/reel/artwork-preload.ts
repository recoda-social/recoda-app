import { artworkUrl } from "#/lib/musickit";

/** 一度読み込んで画像にしたジャケットの URL。同じ URL を何度も読みにいかない。 */
const decoded = new Map<string, Promise<void>>();

/**
 * ジャケットを前もって読み込み、画像として展開（decode）しておく。
 * 展開はメインスレッドで行われるので、動きの最中に初めて描くと、そのフレームが止まる。動き出す前に済ませておく。
 * 読み込みに失敗しても、描くときにもう一度読みにいくだけなので、失敗は無視する。
 */
export function preloadArtworks(urls: ReadonlyArray<string>, size: number): Promise<void> {
  return Promise.all(
    urls.map((url) => {
      const src = artworkUrl(url, size);
      const known = decoded.get(src);
      if (known) {
        return known;
      }
      const img = new Image();
      img.src = src;
      const job = img.decode().catch(() => undefined);
      decoded.set(src, job);
      return job;
    }),
  ).then(() => undefined);
}
