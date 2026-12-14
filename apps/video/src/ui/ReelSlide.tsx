import { easeOut, mix, progress } from "../motion";
import { artStyle, japaneseFont, uiFont } from "../theme";
import type { Song } from "../theme";
import { CloseIcon, HeartIcon, SpeakerIcon } from "./icons";
import { StatusBar } from "./StatusBar";

export type ReelPost = {
  song: Song;
  /** 約 130 字の感想本文。 */
  text: string;
  author: string;
  likes: number;
  /** ジャケットから抽出したごく控えめな暗色の環境光。 */
  ambient: string;
};

/**
 * 似た感覚の感想（約 130 字）を静かに読む 1 枚。
 * 動画全体の黒基調を壊さない深い暗色＋極小の環境光に抑え、
 * ぼかし→くっきり＋フェード（跳ね返りなし）で文章と曲名を見せる。
 */
export function ReelSlide({
  post,
  frame,
  index,
  total,
  hideArt = false,
}: {
  post: ReelPost;
  frame: number;
  index: number;
  total: number;
  /** トランジション中にジャケットを共有要素側へ譲る。 */
  hideArt?: boolean;
}) {
  const quoteIn = progress(frame, 2, 13, easeOut);
  const metaIn = progress(frame, 9, 19, easeOut);
  const quoteBlur = mix(4, 0, quoteIn);
  const metaBlur = mix(3, 0, metaIn);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        fontFamily: uiFont,
        color: "#ececef",
        backgroundColor: "#0a0d0c",
        backgroundImage: `radial-gradient(ellipse 92% 58% at 50% 48%, ${post.ambient} 0%, rgba(10, 13, 12, 0.96) 70%, #070908 100%)`,
        WebkitFontSmoothing: "antialiased",
      }}
    >
      {/* 上部ナビゲーション（ボケ帯に溶ける控えめなコントラスト） */}
      <div style={{ position: "absolute", top: 0, right: 0, left: 0 }}>
        <StatusBar ink="rgba(255, 255, 255, 0.72)" />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "36px 1fr 36px",
            alignItems: "center",
            marginTop: 6,
            paddingInline: 16,
            color: "rgba(255, 255, 255, 0.45)",
          }}
        >
          <span style={{ display: "grid", placeItems: "center", width: 32, height: 32 }}>
            <CloseIcon size={14} />
          </span>
          <span
            style={{ fontSize: 12, fontWeight: 500, textAlign: "center", letterSpacing: "0.08em" }}
          >
            {index + 1} / {total}
          </span>
          <span style={{ display: "grid", placeItems: "center", width: 32, height: 32 }}>
            <SpeakerIcon size={15} />
          </span>
        </div>
      </div>

      {/* 中央：曲情報 + 約 130 字の感想本文 + 投稿者（共有要素トランジションと 0px 誤差で一致するよう絶対配置） */}
      <div
        style={{
          position: "absolute",
          top: 256,
          left: 26,
          right: 26,
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        {/* 曲のヘッダー */}
        <div
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            opacity: metaIn,
            filter: metaBlur > 0.05 ? `blur(${metaBlur}px)` : undefined,
          }}
        >
          <div style={{ ...artStyle(post.song.art, 44, 8), opacity: hideArt ? 0 : 1 }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span
              style={{
                fontSize: 14.5,
                fontWeight: 600,
                letterSpacing: "-0.01em",
                color: "#f0f0f2",
              }}
            >
              {post.song.title}
            </span>
            <span style={{ fontSize: 12, color: "rgba(236, 236, 239, 0.56)" }}>
              {post.song.artist}
            </span>
          </div>
        </div>

        {/* 感想の本文（約 130 字を落ち着いた行間で組む） */}
        <p
          style={{
            margin: 0,
            fontFamily: japaneseFont,
            fontSize: 16.5,
            fontWeight: 500,
            lineHeight: 1.88,
            letterSpacing: "0.02em",
            color: "#f0f0f3",
            opacity: quoteIn,
            filter: quoteBlur > 0.05 ? `blur(${quoteBlur}px)` : undefined,
          }}
        >
          {post.text}
        </p>

        {/* 繊細な区切り線 + 投稿者 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 14,
            borderTop: "1px solid rgba(255, 255, 255, 0.1)",
            opacity: metaIn,
            filter: metaBlur > 0.05 ? `blur(${metaBlur}px)` : undefined,
          }}
        >
          <span
            style={{
              fontSize: 12.5,
              fontWeight: 500,
              letterSpacing: "0.02em",
              color: "rgba(236, 236, 239, 0.62)",
            }}
          >
            @{post.author}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontVariantNumeric: "tabular-nums",
              color: "rgba(236, 236, 239, 0.45)",
            }}
          >
            <HeartIcon size={14} />
            {post.likes}
          </span>
        </div>
      </div>

      {/* 下部の控えめなガイド（ボケ帯に溶ける） */}
      <p
        style={{
          position: "absolute",
          right: 0,
          bottom: 34,
          left: 0,
          margin: 0,
          fontSize: 11.5,
          letterSpacing: "0.06em",
          textAlign: "center",
          color: "rgba(255, 255, 255, 0.28)",
        }}
      >
        上にスワイプで次の感想
      </p>
    </div>
  );
}
