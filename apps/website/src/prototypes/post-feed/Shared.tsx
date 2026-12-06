import { useState } from "react";

// スライドごとの色を CSS 変数で渡すために、style に --xxx を書けるようにする。
declare module "react" {
  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}
import type { FeedPost } from "./data";

/** 右側のアクション。いいねは押すと切り替わり、Apple Music は実際に開く。 */
export function SlideActions({ post, className }: { post: FeedPost; className: string }) {
  const [liked, setLiked] = useState(false);
  return (
    <div className={className}>
      <button
        type="button"
        className="pf-action"
        aria-pressed={liked}
        aria-label={liked ? "いいねを取り消す" : "いいね"}
        onClick={() => setLiked((v) => !v)}
      >
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z"
            fill={liked ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <a
        className="pf-action"
        href={post.song.url}
        target="_blank"
        rel="noreferrer"
        aria-label="Apple Music で開く"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M9 18V6l11-2v12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="6.5" cy="18" r="2.5" fill="currentColor" />
          <circle cx="17.5" cy="16" r="2.5" fill="currentColor" />
        </svg>
      </a>
    </div>
  );
}

export function Chrome({
  count,
  active,
  onClose,
}: {
  count: number;
  active: number;
  onClose: () => void;
}) {
  return (
    <div className="pf-chrome">
      <button type="button" className="pf-back" onClick={onClose} aria-label="チャットに戻る">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <span className="pf-count">{`${active + 1} / ${count}`}</span>
    </div>
  );
}

/** 最初の 1 枚だけに出す、下へ送れることを知らせる表示。一度送ったら消す。 */
export function ScrollHint({ show, className }: { show: boolean; className: string }) {
  return (
    <p className={className} data-hidden={!show || undefined} aria-hidden={!show}>
      上にスワイプで次の感想
    </p>
  );
}
