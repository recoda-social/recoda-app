import { create, props } from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";

/** Apple の公式バッジ（日本語、縦 120px の画像）。画面での最小の高さは 40px。 */
const BADGE = { src: "/assets/apple-music-listen-on-ja.webp", height: 40, ratio: 311 / 120 };
const BADGE_WIDTH = Math.round(BADGE.height * BADGE.ratio);

/**
 * 曲の Apple Music のページへの、Apple の公式バッジ「Apple Music で聴く」のリンク。URL がなければ何も出さない。
 * Apple Music Identity Guidelines に従い、バッジは手を加えずに使い（大きさだけ変える）、周りに高さの 1/10 の余白を空ける。
 */
export function AppleMusicBadgeLink({
  href,
  style,
}: {
  href: string | null | undefined;
  /** 置く場所ごとの見た目（出てくる動きなど） */
  style?: StyleXStyles;
}) {
  if (!href) {
    return null;
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" {...props(styles.link, style)}>
      <img
        src={BADGE.src}
        alt="Apple Music で聴く"
        width={BADGE_WIDTH}
        height={BADGE.height}
        {...props(styles.img)}
      />
    </a>
  );
}

const styles = create({
  link: {
    display: "inline-block",
    flexShrink: 0,
    alignSelf: "flex-start",
    margin: Math.ceil(BADGE.height / 10),
    lineHeight: 0,
  },
  img: {
    display: "block",
    width: BADGE_WIDTH,
    height: BADGE.height,
  },
});
