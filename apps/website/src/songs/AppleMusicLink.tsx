import { create, props } from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { ReactNode } from "react";

/**
 * 曲やアーティストの Apple Music のページへの、Apple の公式の絵柄のリンク。
 * 絵柄は Apple の素材をそのまま使い（大きさだけ変える）、周りに高さの 1/10 の余白を空ける。
 * 場所に合わせて、バッジ（AppleMusicBadgeLink）かロックアップ（AppleMusicLockupLink）を選ぶ。
 */
function AppleMusicLink({
  href,
  height,
  style,
  children,
}: {
  href: string;
  /** 絵柄の高さ。余白はこの 1/10 にする */
  height: number;
  /** 置く場所ごとの見た目（出てくる動きなど） */
  style?: StyleXStyles;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      {...props(styles.link(Math.ceil(height / 10)), style)}
    >
      {children}
    </a>
  );
}

/** Apple の公式バッジ（日本語、縦 120px の画像）。画面での最小の高さは 40px。 */
const BADGE = { src: "/assets/apple-music-listen-on-ja.webp", height: 40, ratio: 311 / 120 };

/** 黒地のバッジ「Apple Music で聴く」。再生する場所や、曲を 1 つだけ見せる画面に置く。URL がなければ何も出さない。 */
export function AppleMusicBadgeLink({
  href,
  style,
}: {
  href: string | null | undefined;
  style?: StyleXStyles;
}) {
  if (!href) {
    return null;
  }
  const width = Math.round(BADGE.height * BADGE.ratio);
  return (
    <AppleMusicLink href={href} height={BADGE.height} style={style}>
      <img
        src={BADGE.src}
        alt="Apple Music で聴く"
        width={width}
        height={BADGE.height}
        {...props(styles.img(width, BADGE.height))}
      />
    </AppleMusicLink>
  );
}

/** Apple の公式ロックアップ（単色）。明るい背景には黒、暗い背景には白を使う。最小の高さは 25px。 */
const LOCKUP = {
  black: "/assets/apple-music-lockup-black-ja.svg",
  white: "/assets/apple-music-lockup-white-ja.svg",
  height: 25,
  ratio: 89.5741 / 26.164,
};

/** 小さいロックアップ「Apple Music で聴く」。一覧の行に置く。URL がなければ何も出さない。 */
export function AppleMusicLockupLink({ href }: { href: string | null | undefined }) {
  if (!href) {
    return null;
  }
  const width = Math.round(LOCKUP.height * LOCKUP.ratio);
  return (
    <AppleMusicLink href={href} height={LOCKUP.height}>
      <picture>
        <source srcSet={LOCKUP.white} media="(prefers-color-scheme: dark)" />
        <img
          src={LOCKUP.black}
          alt="Apple Music で聴く"
          width={width}
          height={LOCKUP.height}
          {...props(styles.img(width, LOCKUP.height))}
        />
      </picture>
    </AppleMusicLink>
  );
}

const styles = create({
  link: (space: number) => ({
    display: "inline-block",
    flexShrink: 0,
    alignSelf: "flex-start",
    margin: space,
    lineHeight: 0,
  }),
  img: (width: number, height: number) => ({
    display: "block",
    width,
    height,
  }),
});
