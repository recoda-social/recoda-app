import { loadDefaultJapaneseParser } from "budoux";
import { Fragment } from "react";
import type { CSSProperties } from "react";
import {
  Img,
  interpolate,
  interpolateColors,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { easeInOutLong, easeOut, mix, progress } from "../../../motion";
import { headingFont } from "../../../theme";
import { FloatingNotes } from "../../../ui/searching";
import { COLORS, FONT_STACK, STREAMING_ARTWORKS } from "../../data/script";

const budouxParser = loadDefaultJapaneseParser();

function BudouxText({ text }: { text: string }) {
  return (
    <span style={{ wordBreak: "keep-all", overflowWrap: "anywhere" }}>
      {budouxParser.parse(text).map((phrase, index) => (
        <Fragment key={`${phrase}-${index}`}>
          {index > 0 && <wbr />}
          {phrase}
        </Fragment>
      ))}
    </span>
  );
}

interface ReelSlideData {
  id: string;
  artworkSrc: string;
  bgColor: string;
  inkColor: string;
  mutedInkColor: string;
  quote: string;
  title: string;
  artist: string;
  author: string;
  footerHint: string;
  tiltDeg: number;
}

const POSTED_TRACK = {
  title: "After the Rain",
  artist: "Kuroda Trio",
  artworkSrc: STREAMING_ARTWORKS.rainyAlley,
  review:
    "雨上がりの帰り道、イヤホン越しにこのイントロが流れた瞬間に景色が一変した。派手に盛り上げず、余白とグルーヴだけで連れていかれる感じが好き。夜の空気を吸いたくなるときに何度も戻ってくる。",
};

const REEL_SLIDES: readonly [ReelSlideData, ReelSlideData, ReelSlideData] = [
  {
    id: "reel-1",
    artworkSrc: STREAMING_ARTWORKS.sunsetTrain,
    bgColor: "#D8B4B8",
    inkColor: "#171315",
    mutedInkColor: "rgba(23, 19, 21, 0.72)",
    quote:
      "夕方の各駅停車、窓に映る自分の顔とオレンジ色の雲を見ながら聴くのがいちばん好き。サビで急に視界が開ける瞬間に、今日あった小さなモヤモヤがぜんぶほどけていく感じがする。",
    title: "夕暮れの窓辺",
    artist: "Haruka & The Band",
    author: "mika",
    footerHint: "上にスワイプで次の感想",
    tiltDeg: -2.5,
  },
  {
    id: "reel-2",
    artworkSrc: STREAMING_ARTWORKS.monoBand,
    bgColor: "#D5D5D5",
    inkColor: "#141414",
    mutedInkColor: "rgba(20, 20, 20, 0.65)",
    quote:
      "乾いたスネアとベースだけのイントロからもう引き込まれる。装飾を削ぎ落とした音なのに、なぜかすごく体温がある。ヘッドホンで聴くと部屋の空気まで伝わってくるのがたまらない。",
    title: "Concrete Shadows",
    artist: "MONOGRAM",
    author: "ren_k",
    footerHint: "上にスワイプで次の感想",
    tiltDeg: -2,
  },
  {
    id: "reel-3",
    artworkSrc: STREAMING_ARTWORKS.midnightMoon,
    bgColor: "#0D192B",
    inkColor: "#EFF3F8",
    mutedInkColor: "rgba(239, 243, 248, 0.72)",
    quote:
      "日付が変わる頃、コンビニの袋を提げて歩く住宅街で聴くのが好き。一音一音が遠くの灯りみたいに静かに落ちてきて、家の前に着いても曲が終わるまで夜風に当たっていたくなる。",
    title: "Silver Tide",
    artist: "Nagi Ambient",
    author: "sora",
    footerHint: "上にスワイプでチャットに戻る",
    tiltDeg: -2.5,
  },
];

const WEEK_DAYS = [
  { dow: "日", num: "13", active: false },
  { dow: "月", num: "14", active: false },
  { dow: "火", num: "15", active: false },
  { dow: "水", num: "16", active: false },
  { dow: "木", num: "17", active: false },
  { dow: "金", num: "18", active: true },
  { dow: "土", num: "19", active: false },
] as const;

const DECK_CARD_FRAMES = 12.6; // 420ms @ 30fps (ResultDeck.tsx CARD_MS)
const DECK_IMPACT_FRAMES = DECK_CARD_FRAMES / 3; // 140ms @ 30fps (IMPACT_MS)
const DECK_STEP_FRAMES = 2.85; // ~95ms @ 30fps
const DECK_LAND_AT = 45; // Bar 4 Beat 4 (825f = 27.50s)

/** 本番 view-transition.ts と同じ、アートワーク中心から広がるソフトな円マスクの展開区間（Bar 5 Beat 1 = 840f = 28.00s）。 */
const OPEN_START = 60;
const OPEN_FRAMES = 20;
const OPEN_END = OPEN_START + OPEN_FRAMES;

/** 本番 view-transition.ts と同じ、75%〜100% を ease-in-out で 15 段に刻んだ柔らかい円マスク。 */
const SOFT_CIRCLE = `radial-gradient(closest-side, #000 75%, ${Array.from(
  { length: 15 },
  (_, i) => {
    const t = (i + 1) / 15;
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    return `rgba(0, 0, 0, ${(1 - eased).toFixed(3)}) ${(75 + 25 * t).toFixed(1)}%`;
  },
).join(", ")})`;

const DECK_RESTING = [
  { x: 0, rotate: -2, z: 3 },
  { x: 32, rotate: 9, z: 2 },
  { x: -26, rotate: -12, z: 1 },
] as const;

/** ResultDeck.tsx と同一の 3 枚扇状カードデッキ出現アニメーション。 */
function ArtworkResultDeck({
  frame,
  landAt,
  artworks,
  cardSize,
  hideTop = false,
}: {
  frame: number;
  landAt: number;
  artworks: readonly [string, string, string];
  cardSize: number;
  hideTop?: boolean;
}) {
  const scaleRatio = cardSize / 124;
  return (
    <div
      style={{
        position: "relative",
        width: Math.round(168 * scaleRatio),
        height: Math.round(150 * scaleRatio),
        marginTop: Math.round(12 * scaleRatio),
        marginLeft: Math.round(6 * scaleRatio),
      }}
    >
      {([2, 1, 0] as const).map((index, order) => {
        if (hideTop && index === 0) {
          return null;
        }
        const rest = DECK_RESTING[index];
        const restX = rest.x * scaleRatio;
        const impact = landAt - (2 - order) * DECK_STEP_FRAMES;
        const start = impact - DECK_IMPACT_FRAMES;
        const end = start + DECK_CARD_FRAMES;
        if (frame < start) {
          return null;
        }

        const enter = progress(frame, start, impact);
        const settle = progress(frame, impact, end, easeOut);

        const opacity = interpolate(frame, [start, impact], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const y = frame < impact ? mix(28 * scaleRatio, 0, enter) : 0;
        const x = frame < impact ? mix(0, restX, enter) : restX;
        const rotate = frame < impact ? mix(0, rest.rotate, enter) : rest.rotate;
        const scale = frame < impact ? mix(0.86, 1.06, enter) : mix(1.06, 1, settle);

        return (
          <Img
            key={artworks[index]}
            src={staticFile(artworks[index])}
            style={{
              position: "absolute",
              top: Math.round(10 * scaleRatio),
              left: Math.round(20 * scaleRatio),
              width: cardSize,
              height: cardSize,
              objectFit: "cover",
              borderRadius: Math.round(12 * scaleRatio),
              zIndex: rest.z,
              opacity,
              boxShadow: "0 12px 34px rgba(0, 0, 0, 0.18), 0 3px 8px rgba(0, 0, 0, 0.12)",
              transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rotate.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
            }}
          />
        );
      })}
    </div>
  );
}

function RecodaChatView({
  frame,
  isDesktop,
  containerWidth,
  hideDeckTop,
}: {
  frame: number;
  isDesktop: boolean;
  containerWidth: number;
  hideDeckTop: boolean;
}) {
  const colW = isDesktop ? 840 : containerWidth;
  const padX = isDesktop ? 24 : 16;
  const bubbleH = isDesktop ? 236 : 210;
  const bubbleW = colW - padX * 2 - (isDesktop ? 52 : 40);
  const bubbleRect = { x: padX, y: isDesktop ? 22 : 14, w: bubbleW, h: bubbleH };
  const replyIconTarget = { x: padX + (isDesktop ? 19 : 14), y: bubbleRect.y + bubbleH + 38 };
  const deckCardSize = isDesktop ? 156 : 112;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        backgroundColor: "#FFFFFF",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        fontFamily: FONT_STACK,
        color: COLORS.lightTextPrimary,
      }}
    >
      {/* Top brand chrome (full width bar, centered content on desktop) */}
      <div
        style={{
          width: "100%",
          borderBottom: "1px solid rgba(0, 0, 0, 0.06)",
          display: "flex",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: colW,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: isDesktop ? "18px 24px 14px 24px" : "18px 18px 12px 18px",
            boxSizing: "border-box",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: isDesktop ? 12 : 9 }}>
            <Img
              src={staticFile("recoda-icon.png")}
              style={{
                width: isDesktop ? 36 : 28,
                height: isDesktop ? 36 : 28,
                borderRadius: isDesktop ? 9 : 7,
                display: "block",
              }}
            />
            <span
              style={{
                fontFamily: headingFont,
                fontSize: isDesktop ? 26 : 19,
                fontWeight: 700,
                letterSpacing: "-0.025em",
              }}
            >
              Recoda
            </span>
          </div>

          <div
            style={{
              width: isDesktop ? 38 : 30,
              height: isDesktop ? 38 : 30,
              borderRadius: "50%",
              backgroundColor: "#EFEFF2",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: isDesktop ? 15 : 12,
              fontWeight: 600,
              color: "#55555A",
            }}
          >
            Uc
          </div>
        </div>
      </div>

      {/* Main centered column */}
      <div style={{ width: colW, flex: 1, display: "flex", flexDirection: "column" }}>
        {/* Week calendar strip */}
        <div
          style={{
            padding: isDesktop ? "14px 24px 16px 24px" : "12px 16px 14px 16px",
            borderBottom: "1px solid rgba(0, 0, 0, 0.06)",
            display: "flex",
            flexDirection: "column",
            gap: isDesktop ? 12 : 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: isDesktop ? 18 : 14, fontWeight: 700 }}>2026年12月</span>
              <span style={{ fontSize: isDesktop ? 16 : 13, color: COLORS.lightTextMuted }}>
                ‹ &nbsp; ›
              </span>
            </div>
            <div
              style={{
                padding: isDesktop ? "4px 14px" : "3px 10px",
                borderRadius: 999,
                border: "1px solid rgba(0, 0, 0, 0.12)",
                fontSize: isDesktop ? 14 : 11.5,
                color: COLORS.lightTextSecondary,
              }}
            >
              月全体
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(7, 1fr)",
              gap: isDesktop ? 10 : 6,
            }}
          >
            {WEEK_DAYS.map((day) => (
              <div
                key={day.num}
                style={{
                  height: isDesktop ? 62 : 52,
                  borderRadius: isDesktop ? 12 : 10,
                  border: day.active ? "2px solid #1D1D1F" : "1px solid rgba(0, 0, 0, 0.08)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  paddingTop: isDesktop ? 6 : 5,
                  gap: isDesktop ? 5 : 4,
                  boxSizing: "border-box",
                  backgroundColor: "#FFFFFF",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: isDesktop ? 13.5 : 10.5,
                  }}
                >
                  <span style={{ color: COLORS.lightTextSecondary }}>{day.dow}</span>
                  <span
                    style={{
                      fontWeight: 700,
                      ...(day.active
                        ? {
                            backgroundColor: "#1D1D1F",
                            color: "#FFFFFF",
                            borderRadius: 999,
                            padding: "0 6px",
                          }
                        : { color: COLORS.lightTextPrimary }),
                    }}
                  >
                    {day.num}
                  </span>
                </div>
                {day.active && (
                  <Img
                    src={staticFile(POSTED_TRACK.artworkSrc)}
                    style={{
                      width: isDesktop ? 24 : 18,
                      height: isDesktop ? 24 : 18,
                      borderRadius: 5,
                      objectFit: "cover",
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Chat thread area with SearchingNotes floating around user bubble into Recoda icon */}
        <div style={{ position: "relative" }}>
          <FloatingNotes
            frame={frame + 24}
            bubble={bubbleRect}
            target={replyIconTarget}
            stopAt={62}
            noteColor="#5C5C66"
          />

          {/* User review post card */}
          <div
            style={{
              padding: isDesktop ? "22px 24px 0 24px" : "14px 16px 0 16px",
              display: "flex",
              gap: isDesktop ? 14 : 10,
              position: "relative",
              zIndex: 1,
            }}
          >
            <div
              style={{
                flex: 1,
                height: bubbleH,
                boxSizing: "border-box",
                backgroundColor: "#F5F5F7",
                border: "1px solid rgba(0, 0, 0, 0.06)",
                borderRadius: isDesktop ? 22 : 18,
                padding: isDesktop ? "18px 22px" : 14,
                display: "flex",
                flexDirection: "column",
                gap: isDesktop ? 16 : 12,
              }}
            >
              {/* Attached track pill */}
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid rgba(0, 0, 0, 0.07)",
                  borderRadius: isDesktop ? 15 : 13,
                  padding: isDesktop ? "11px 16px" : "9px 12px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: isDesktop ? 14 : 10,
                    minWidth: 0,
                  }}
                >
                  <Img
                    src={staticFile(POSTED_TRACK.artworkSrc)}
                    style={{
                      width: isDesktop ? 56 : 44,
                      height: isDesktop ? 56 : 44,
                      borderRadius: isDesktop ? 10 : 8,
                      objectFit: "cover",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: isDesktop ? 20 : 14.5,
                        fontWeight: 700,
                        color: COLORS.lightTextPrimary,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {POSTED_TRACK.title}
                    </div>
                    <div
                      style={{
                        fontSize: isDesktop ? 16 : 12.5,
                        color: COLORS.lightTextSecondary,
                      }}
                    >
                      {POSTED_TRACK.artist}
                    </div>
                  </div>
                </div>
                <svg
                  width={isDesktop ? 16 : 13}
                  height={isDesktop ? 16 : 13}
                  viewBox="0 0 14 14"
                  fill="#3A3A3C"
                  style={{ flexShrink: 0 }}
                >
                  <path d="M3.5 2L11.5 7L3.5 12V2Z" />
                </svg>
              </div>

              {/* Review body */}
              <div
                style={{
                  fontSize: isDesktop ? 21 : 14.5,
                  fontWeight: 500,
                  lineHeight: 1.56,
                  color: COLORS.lightTextPrimary,
                  letterSpacing: "-0.01em",
                }}
              >
                <BudouxText text={POSTED_TRACK.review} />
              </div>
            </div>

            <div
              style={{
                width: isDesktop ? 38 : 30,
                height: isDesktop ? 38 : 30,
                borderRadius: "50%",
                backgroundColor: "#EFEFF2",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: isDesktop ? 14 : 11.5,
                fontWeight: 600,
                color: "#55555A",
                flexShrink: 0,
                marginTop: 4,
              }}
            >
              Uc
            </div>
          </div>

          {/* Recoda searching reply + ResultDeck */}
          <div
            style={{
              padding: isDesktop ? "24px 24px 0 24px" : "20px 18px 0 18px",
              display: "flex",
              alignItems: "flex-start",
              gap: isDesktop ? 14 : 12,
              position: "relative",
              zIndex: 1,
            }}
          >
            <Img
              src={staticFile("recoda-icon.png")}
              style={{
                width: isDesktop ? 36 : 28,
                height: isDesktop ? 36 : 28,
                borderRadius: isDesktop ? 9 : 7,
                flexShrink: 0,
                marginTop: 2,
              }}
            />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                fontSize: isDesktop ? 19.5 : 14.5,
                fontWeight: 500,
                lineHeight: 1.5,
                color: COLORS.lightTextPrimary,
              }}
            >
              <div
                style={{ height: isDesktop ? 32 : 45, whiteSpace: isDesktop ? "nowrap" : "normal" }}
              >
                {frame >= DECK_LAND_AT - 10
                  ? `「${POSTED_TRACK.title}」の感想を投稿しました。近い感覚の曲が 3 件見つかりました。`
                  : `「${POSTED_TRACK.title}」の感想を投稿しました。近い感覚の曲を探しています…`}
              </div>
              <ArtworkResultDeck
                frame={frame}
                landAt={DECK_LAND_AT}
                cardSize={deckCardSize}
                artworks={[
                  REEL_SLIDES[0].artworkSrc,
                  REEL_SLIDES[1].artworkSrc,
                  REEL_SLIDES[2].artworkSrc,
                ]}
                hideTop={hideDeckTop}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom composer */}
      <div
        style={{
          width: colW,
          padding: isDesktop ? "12px 24px 22px 24px" : "12px 16px 18px 16px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: 3,
              borderRadius: 999,
              border: "1px solid rgba(0, 0, 0, 0.1)",
              fontSize: isDesktop ? 14 : 11.5,
            }}
          >
            <span
              style={{
                backgroundColor: "#1D1D1F",
                color: "#FFFFFF",
                padding: isDesktop ? "5px 14px" : "4px 10px",
                borderRadius: 999,
                fontWeight: 600,
              }}
            >
              感想を書く
            </span>
            <span
              style={{
                color: COLORS.lightTextSecondary,
                padding: isDesktop ? "5px 14px" : "4px 10px",
              }}
            >
              曲だけを記録
            </span>
          </div>
          <div
            style={{
              padding: isDesktop ? "6px 14px" : "5px 10px",
              borderRadius: 999,
              border: "1px solid rgba(0, 0, 0, 0.1)",
              fontSize: isDesktop ? 14 : 11.5,
              color: COLORS.lightTextPrimary,
            }}
          >
            全員に公開 ⌄
          </div>
        </div>

        <div
          style={{
            backgroundColor: "#F5F5F7",
            border: "1px solid rgba(0, 0, 0, 0.08)",
            borderRadius: isDesktop ? 20 : 18,
            padding: isDesktop ? "14px 18px" : "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: isDesktop ? 16 : 14,
          }}
        >
          <span style={{ fontSize: isDesktop ? 17 : 14, color: COLORS.lightTextMuted }}>
            曲を選んで感想を書く...
          </span>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", gap: 10 }}>
              <span
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid rgba(0, 0, 0, 0.08)",
                  borderRadius: 999,
                  padding: isDesktop ? "5px 14px" : "4px 10px",
                  fontSize: isDesktop ? 14.5 : 12,
                  fontWeight: 500,
                }}
              >
                ＋ 曲を選ぶ
              </span>
              <span
                style={{
                  backgroundColor: "#EFEFF2",
                  borderRadius: 999,
                  padding: isDesktop ? "5px 14px" : "4px 10px",
                  fontSize: isDesktop ? 14.5 : 12,
                  color: COLORS.lightTextMuted,
                }}
              >
                ✦ ヒント (2/2)
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: isDesktop ? 14 : 11.5, color: COLORS.lightTextMuted }}>
                0 / 140
              </span>
              <div
                style={{
                  width: isDesktop ? 32 : 26,
                  height: isDesktop ? 32 : 26,
                  borderRadius: "50%",
                  backgroundColor: "#B0B0B8",
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: isDesktop ? 16 : 13,
                  fontWeight: 700,
                }}
              >
                ↑
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PosterSlideContent({
  slide,
  height,
  isDesktop,
  hideArt = false,
}: {
  slide: ReelSlideData;
  height: number;
  isDesktop: boolean;
  hideArt?: boolean;
}) {
  const artTop = Math.round(height * (isDesktop ? 0.16 : 0.22));
  const artSize = isDesktop ? 168 : 136;
  const contentWidth = isDesktop ? 780 : undefined;

  return (
    <div
      style={{
        width: "100%",
        height,
        flexShrink: 0,
        padding: isDesktop ? `${artTop}px 0 36px 0` : `${artTop}px 28px 34px 28px`,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        color: slide.inkColor,
        fontFamily: FONT_STACK,
        position: "relative",
      }}
    >
      <div
        style={{
          width: contentWidth ?? "100%",
          display: "flex",
          flexDirection: "column",
          gap: isDesktop ? 36 : 30,
        }}
      >
        {/* Tilted artwork with Recoda's signature framed hard drop-shadow */}
        <div
          style={{
            width: artSize,
            height: artSize,
            borderRadius: 8,
            overflow: "hidden",
            border: `${isDesktop ? 3.5 : 2.5}px solid ${slide.inkColor}`,
            boxShadow: `${isDesktop ? 7 : 5}px ${isDesktop ? 7 : 5}px 0px ${slide.inkColor}`,
            transform: `rotate(${slide.tiltDeg}deg)`,
            transformOrigin: "center center",
            backgroundColor: slide.bgColor,
            opacity: hideArt ? 0 : 1,
          }}
        >
          <Img
            src={staticFile(slide.artworkSrc)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        </div>

        {/* Bold editorial review typography (BudouX phrase-aware line breaks) */}
        <div
          style={{
            fontSize: isDesktop ? 35 : 22.5,
            fontWeight: 800,
            lineHeight: 1.56,
            letterSpacing: "-0.015em",
            color: slide.inkColor,
          }}
        >
          <BudouxText text={slide.quote} />
        </div>

        {/* Divider + track & author metadata */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: isDesktop ? 18 : 14,
            marginTop: 4,
          }}
        >
          <div
            style={{
              width: isDesktop ? "100%" : "86%",
              height: isDesktop ? 3 : 2.5,
              backgroundColor: slide.inkColor,
            }}
          />
          <div
            style={{
              width: isDesktop ? "100%" : "86%",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <span
                style={{ fontSize: isDesktop ? 23 : 15, fontWeight: 700, color: slide.inkColor }}
              >
                {slide.title}
              </span>
              <span
                style={{
                  fontSize: isDesktop ? 19 : 13,
                  fontWeight: 500,
                  color: slide.mutedInkColor,
                }}
              >
                {slide.artist}
              </span>
            </div>
            <span
              style={{ fontSize: isDesktop ? 22 : 14.5, fontWeight: 700, color: slide.inkColor }}
            >
              {slide.author}
            </span>
          </div>
        </div>
      </div>

      {/* Right-edge action icons (heart & music note) */}
      <div
        style={{
          position: "absolute",
          right: isDesktop ? 40 : 20,
          bottom: isDesktop ? 96 : 112,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: isDesktop ? 24 : 18,
          color: slide.inkColor,
        }}
      >
        <svg
          width={isDesktop ? 30 : 22}
          height={isDesktop ? 30 : 22}
          viewBox="0 0 24 24"
          fill="none"
        >
          <path
            d="M12 20.5C12 20.5 4 15.2 4 9.2C4 6.5 6.1 4.5 8.6 4.5C10.1 4.5 11.4 5.3 12 6.5C12.6 5.3 13.9 4.5 15.4 4.5C17.9 4.5 20 6.5 20 9.2C20 15.2 12 20.5 12 20.5Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg
          width={isDesktop ? 28 : 20}
          height={isDesktop ? 28 : 20}
          viewBox="0 0 24 24"
          fill="none"
        >
          <path
            d="M9 18V5L20 3V16"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="6.5" cy="18" r="2.5" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="17.5" cy="16" r="2.5" stroke="currentColor" strokeWidth="1.9" />
        </svg>
      </div>

      {/* Bottom swipe hint */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 4,
          color: slide.mutedInkColor,
          fontSize: isDesktop ? 16 : 12.5,
          fontWeight: 500,
        }}
      >
        <span>{slide.footerHint}</span>
        <svg width="18" height="11" viewBox="0 0 16 10" fill="none">
          <path
            d="M3 8L8 3L13 8"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

export function RecodaLiveShowcase({ startOffset = 0 }: { startOffset?: number }) {
  const rawFrame = useCurrentFrame();
  const frame = Math.max(0, rawFrame - startOffset);
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const isDesktop = !isVertical;

  // Desktop 16:9 uses spacious Web layout (1640x940);
  // Vertical 9:16 renders a full-bleed native mobile app viewport (430x764 logical -> scaled to fill 1080x1920)
  const mobileScale = isVertical ? width / 430 : 1;
  const frameWidth = isDesktop ? 1640 : 430;
  const frameHeight = isDesktop ? 940 : Math.round(height / mobileScale);

  // S07 Showcase timeline (240f = 8.00s = 4 exact bars @ 120 BPM, 780..1020f):
  //   0..45f:    Chat post + SearchingNotes -> ResultDeck 3 cards land on Bar 4 Beat 4 (45f = 825f)
  //   60..80f:   Bar 5 Beat 1 (840f = 28.00s): SOFT_CIRCLE Poster Reel reveal + Climax Bloom!
  //   60..120f:  Bar 5 (2.00s): Poster Reel slide 1/3 (Rose)
  //   120..180f: Bar 6 (2.00s): Vertical swipe to slide 2/3 (White) on exact Bar 6 Beat 1 (900f = 30.00s)
  //   180..240f: Bar 7 (2.00s): Vertical swipe to slide 3/3 (Navy) on exact Bar 7 Beat 1 (960f = 32.00s)
  const openT = progress(frame, OPEN_START, OPEN_END, easeInOutLong);
  const isTransitioning = frame >= OPEN_START && frame < OPEN_END;
  const showReel = frame >= OPEN_START;
  const showChat = frame < OPEN_END;

  const swipe1 =
    frame >= 120
      ? spring({
          frame: frame - 120,
          fps,
          config: { damping: 22, stiffness: 190, mass: 0.85 },
        })
      : 0;

  const swipe2 =
    frame >= 180
      ? spring({
          frame: frame - 180,
          fps,
          config: { damping: 22, stiffness: 190, mass: 0.85 },
        })
      : 0;

  const scrollIndex = swipe1 + swipe2;
  const activeSlideNum = scrollIndex < 0.5 ? 1 : scrollIndex < 1.5 ? 2 : 3;

  const reelBg = interpolateColors(
    scrollIndex,
    [0, 1, 2],
    [REEL_SLIDES[0].bgColor, REEL_SLIDES[1].bgColor, REEL_SLIDES[2].bgColor],
  );
  const chromeInk = interpolateColors(
    scrollIndex,
    [0, 1, 2],
    [REEL_SLIDES[0].inkColor, REEL_SLIDES[1].inkColor, REEL_SLIDES[2].inkColor],
  );
  const buttonBg = interpolateColors(
    scrollIndex,
    [0, 1, 2],
    ["rgba(0, 0, 0, 0.1)", "rgba(0, 0, 0, 0.06)", "rgba(255, 255, 255, 0.14)"],
  );

  // Exact start/end geometry for shared-element hero artwork (ResultDeck card0 -> PosterSlide 1 artwork)
  const fromArt = isDesktop
    ? { x: 507, y: 547, size: 156, radius: 15, rotate: -2 }
    : { x: 82, y: 455, size: 112, radius: 11, rotate: -2 };
  const toArt = isDesktop
    ? {
        x: (frameWidth - 780) / 2,
        y: Math.round(frameHeight * 0.16),
        size: 168,
        radius: 8,
        rotate: REEL_SLIDES[0].tiltDeg,
      }
    : {
        x: 28,
        y: Math.round(frameHeight * 0.22),
        size: 136,
        radius: 8,
        rotate: REEL_SLIDES[0].tiltDeg,
      };

  const maskOrigin = { x: fromArt.x + fromArt.size / 2, y: fromArt.y + fromArt.size / 2 };
  const maxMaskDiameter = Math.hypot(frameWidth, frameHeight) * 2.1;
  const circleSize = mix(0, maxMaskDiameter, openT);

  const reelMaskStyle: CSSProperties =
    openT < 1
      ? {
          maskImage: SOFT_CIRCLE,
          WebkitMaskImage: SOFT_CIRCLE,
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskSize: `${circleSize.toFixed(1)}px ${circleSize.toFixed(1)}px`,
          WebkitMaskSize: `${circleSize.toFixed(1)}px ${circleSize.toFixed(1)}px`,
          maskPosition: `${(maskOrigin.x - circleSize / 2).toFixed(1)}px ${(maskOrigin.y - circleSize / 2).toFixed(1)}px`,
          WebkitMaskPosition: `${(maskOrigin.x - circleSize / 2).toFixed(1)}px ${(maskOrigin.y - circleSize / 2).toFixed(1)}px`,
        }
      : {};

  const heroX = mix(fromArt.x, toArt.x, openT);
  const heroY = mix(fromArt.y, toArt.y, openT);
  const heroSize = mix(fromArt.size, toArt.size, openT);
  const heroRadius = mix(fromArt.radius, toArt.radius, openT);
  const heroRotate = mix(fromArt.rotate, toArt.rotate, openT);
  const heroBorderAlpha = progress(frame, OPEN_START + 8, OPEN_END, easeOut);
  const borderW = isDesktop ? 3.5 : 2.5;
  const shadowOffset = isDesktop ? 7 : 5;

  return (
    <div
      style={{
        width: isVertical ? width : frameWidth,
        height: isVertical ? height : frameHeight,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: frameWidth,
          height: frameHeight,
          borderRadius: isDesktop ? 26 : 0,
          overflow: "hidden",
          position: "relative",
          backgroundColor: "#FFFFFF",
          border: isDesktop ? "1px solid rgba(0, 0, 0, 0.08)" : "none",
          boxShadow: isDesktop
            ? "0 24px 72px rgba(0, 0, 0, 0.1), 0 4px 16px rgba(0, 0, 0, 0.05)"
            : "none",
          transform: isVertical ? `scale(${mobileScale})` : undefined,
          transformOrigin: "center center",
          flexShrink: 0,
        }}
      >
        {/* Layer 1: Recoda Chat Screen (recedes slightly during View Transition) */}
        {showChat && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 0,
              opacity: isTransitioning ? mix(1, 0.45, openT) : 1,
              filter: isTransitioning ? `blur(${mix(0, 5, openT).toFixed(2)}px)` : undefined,
            }}
          >
            <RecodaChatView
              frame={frame}
              isDesktop={isDesktop}
              containerWidth={frameWidth}
              hideDeckTop={isTransitioning}
            />
          </div>
        )}

        {/* Layer 2: Poster Reel Overlay (soft circle mask expanding from card0 center) */}
        {showReel && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 10,
              backgroundColor: reelBg,
              overflow: "hidden",
              ...reelMaskStyle,
            }}
          >
            {/* Scrolling stack of 3 poster slides */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                transform: `translateY(${-scrollIndex * frameHeight}px)`,
              }}
            >
              {REEL_SLIDES.map((slide, idx) => (
                <PosterSlideContent
                  key={slide.id}
                  slide={slide}
                  height={frameHeight}
                  isDesktop={isDesktop}
                  hideArt={isTransitioning && idx === 0}
                />
              ))}
            </div>

            {/* Persistent top chrome (X, 1 / 3, speaker) */}
            <div
              style={{
                position: "absolute",
                top: isDesktop ? 26 : 20,
                left: isDesktop ? 32 : 20,
                right: isDesktop ? 32 : 20,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontFamily: FONT_STACK,
                color: chromeInk,
              }}
            >
              <div
                style={{
                  width: isDesktop ? 48 : 38,
                  height: isDesktop ? 48 : 38,
                  borderRadius: "50%",
                  backgroundColor: buttonBg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg
                  width={isDesktop ? 20 : 16}
                  height={isDesktop ? 20 : 16}
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <path
                    d="M6 6L18 18M18 6L6 18"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              <span
                style={{
                  fontSize: isDesktop ? 19 : 14,
                  fontWeight: 600,
                  letterSpacing: "0.04em",
                }}
              >
                {activeSlideNum} / {REEL_SLIDES.length}
              </span>

              <div
                style={{
                  width: isDesktop ? 48 : 38,
                  height: isDesktop ? 48 : 38,
                  borderRadius: "50%",
                  backgroundColor: buttonBg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg
                  width={isDesktop ? 22 : 17}
                  height={isDesktop ? 22 : 17}
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <path d="M11 5L6 9H3V15H6L11 19V5Z" fill="currentColor" />
                  <path
                    d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5M18.5 6C21 8.5 21 15.5 18.5 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>
          </div>
        )}

        {/* Layer 3: Shared-element Hero Artwork flying from ResultDeck card0 -> PosterSlide 1 */}
        {isTransitioning && (
          <div
            style={{
              position: "absolute",
              left: heroX,
              top: heroY,
              width: heroSize,
              height: heroSize,
              borderRadius: heroRadius,
              overflow: "hidden",
              zIndex: 20,
              border: `${(borderW * heroBorderAlpha).toFixed(2)}px solid rgba(23, 19, 21, ${heroBorderAlpha.toFixed(3)})`,
              boxShadow: `0 12px 32px rgba(0, 0, 0, ${(0.22 * (1 - heroBorderAlpha)).toFixed(3)}), ${(shadowOffset * heroBorderAlpha).toFixed(2)}px ${(shadowOffset * heroBorderAlpha).toFixed(2)}px 0px rgba(23, 19, 21, ${heroBorderAlpha.toFixed(3)})`,
              transform: `rotate(${heroRotate.toFixed(2)}deg)`,
              transformOrigin: "center center",
              boxSizing: "border-box",
            }}
          >
            <Img
              src={staticFile(REEL_SLIDES[0].artworkSrc)}
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
