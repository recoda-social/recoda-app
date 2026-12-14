import type { CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Camera, DepthOfField, Vignette } from "../film/Film";
import { REEL_TEXT } from "../fonts";
import { easeInOutLong, mix, progress } from "../motion";
import { Phone } from "../phone/Phone";
import { artStyle, SONGS } from "../theme";
import { SHOTS } from "../timeline";
import { POST_TEXT } from "../typing";
import { AssistantRow, ChatScreen, MiniPlayer, TopBar, UserBubble } from "../ui/chat";
import { ReelSlide } from "../ui/ReelSlide";
import type { ReelPost } from "../ui/ReelSlide";
import { FloatingNotes, ResultDeck } from "../ui/searching";
import { StatusBar } from "../ui/StatusBar";

/** 手前のジャケット（index 0）が着地するフレーム（ショットの頭から約 2.5 秒）。 */
const LAND_AT = 76;
const DEAL_START = LAND_AT - 10;

/** 結果着地後、一呼吸おいて本番（view-transition.ts）と同じアートワーク起点の円トランジションでリールへ移る。 */
const OPEN_START = 112; // 着地（76f）から 1.2 秒ホールドして「似た感覚の感想が見つかりました」＋3 枚ジャケットを見せる
const OPEN_FRAMES = 22; // アートワークから円が広がりジャケットが飛ぶ動きをしっかり見せる長さ（約 0.73 秒）
const OPEN_END = OPEN_START + OPEN_FRAMES; // 134f (4.47s) -> 以降 4.33 秒かけて 131 字の感想を読む

/** 本番 view-transition.ts と同じ、75%〜100% を ease-in-out で 15 段に刻んだ柔らかい円マスク。 */
const SOFT_CIRCLE = `radial-gradient(closest-side, #000 75%, ${Array.from(
  { length: 15 },
  (_, i) => {
    const t = (i + 1) / 15;
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    return `rgba(0, 0, 0, ${(1 - eased).toFixed(3)}) ${(75 + 25 * t).toFixed(1)}%`;
  },
).join(", ")})`;

const REEL_POST: ReelPost = {
  song: SONGS.lighthouse,
  text: REEL_TEXT,
  author: "haru",
  likes: 31,
  ambient: "rgba(38, 66, 54, 0.46)",
};

/** ResultDeck 内の一番手前ジャケット（card0）と、ReelSlide 内のジャケットの画面内座標（393×852 基準）。 */
const FROM_ART = { x: 76, y: 497, size: 120, radius: 12, rotate: -2 };
const TO_ART = { x: 26, y: 256, size: 44, radius: 8, rotate: 0 };
const ORIGIN = { x: FROM_ART.x + FROM_ART.size / 2, y: FROM_ART.y + FROM_ART.size / 2 };

/**
 * 進行中 → 結果着地（画面中央） → 本番と同じアートワーク起点の円トランジション → 感想画面。
 * 1 台の端末の中でシームレスにつながることで、「似た感覚で見つかった曲の感想」であることが一目で伝わる。
 */
export function Searching() {
  const frame = useCurrentFrame();
  const found = frame >= DEAL_START;

  // 1) 結果が出たら「似た感覚の感想が見つかりました」＋ 3 枚ジャケットが画面中央に来るよう上へ送る。
  const settle = progress(frame, DEAL_START - 6, LAND_AT + 8, easeInOutLong);
  // 2) 本番と同じ円トランジション（0 → 1）。
  const openT = progress(frame, OPEN_START, OPEN_END, easeInOutLong);
  const camToReel = progress(frame, OPEN_START, OPEN_END + 10, easeInOutLong);
  // 3) リール表示中のゆっくりした読み進めドリフト。
  const reelDrift = progress(frame, OPEN_END, SHOTS.searching.duration);

  const searchDrift = progress(frame, 0, OPEN_START);

  // カメラの補間：Searching（中央に結果） → Reel（読みやすい角度）
  const searchX = mix(85, 65, searchDrift);
  const searchY = mix(150, -195, settle) + mix(0, -18, searchDrift);

  const reelX = mix(-18, -2, reelDrift);
  const reelY = mix(55, -25, reelDrift);

  const posX = mix(searchX, reelX, camToReel);
  const posY = mix(searchY, reelY, camToReel);
  const rotX = mix(9, 13, camToReel);
  const rotY = mix(-7, 4, camToReel);
  const rotZ = mix(-9, 3, camToReel);
  const transform = `translate3d(${posX}px, ${posY}px, 0) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg)`;

  const isTransitioning = frame >= OPEN_START && frame < OPEN_END;
  const showReel = frame >= OPEN_START;
  const showChat = frame < OPEN_END;

  // 本番 view-transition.ts の maskFrame と同じ、アートワーク中心から広がるソフトな円マスク。
  const circleSize = mix(0, 1750, openT);
  const reelMaskStyle: CSSProperties =
    openT < 1
      ? {
          maskImage: SOFT_CIRCLE,
          WebkitMaskImage: SOFT_CIRCLE,
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskSize: `${circleSize}px ${circleSize}px`,
          WebkitMaskSize: `${circleSize}px ${circleSize}px`,
          maskPosition: `${ORIGIN.x - circleSize / 2}px ${ORIGIN.y - circleSize / 2}px`,
          WebkitMaskPosition: `${ORIGIN.x - circleSize / 2}px ${ORIGIN.y - circleSize / 2}px`,
        }
      : {};

  // 共有要素（Lighthouse ジャケット）のモーフィング座標
  const heroX = mix(FROM_ART.x, TO_ART.x, openT);
  const heroY = mix(FROM_ART.y, TO_ART.y, openT);
  const heroSize = mix(FROM_ART.size, TO_ART.size, openT);
  const heroRadius = mix(FROM_ART.radius, TO_ART.radius, openT);
  const heroRotate = mix(FROM_ART.rotate, TO_ART.rotate, openT);

  const scene = () => (
    <Camera transform={transform} perspective={2200}>
      <Phone
        zoom={2.9}
        depthX={mix(-6, 4, camToReel)}
        depthY={8}
        glareAngle={mix(138, 152, camToReel)}
      >
        {/* チャット画面（トランジション中は奥へ暗くぼけて退く） */}
        {showChat ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: isTransitioning ? mix(1, 0.35, openT) : 1,
              filter: isTransitioning ? `blur(${mix(0, 6, openT).toFixed(2)}px)` : undefined,
            }}
          >
            <ChatScreen>
              <StatusBar />
              <TopBar />
              <MiniPlayer song={SONGS.posted} elapsed={95 + frame / 30} />
              <div
                style={{
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  gap: 18,
                  padding: 14,
                }}
              >
                {/* 本番（SearchingNotes.tsx）と同じく音符は zIndex: 0 で投稿カードの背後に置く */}
                <FloatingNotes
                  frame={frame}
                  bubble={{ x: 54, y: 14, w: 296, h: 234 }}
                  target={{ x: 28, y: 282 }}
                  stopAt={DEAL_START - 4}
                />
                <div style={{ position: "relative", zIndex: 1 }}>
                  <UserBubble song={SONGS.posted} text={POST_TEXT} />
                </div>
                <div style={{ position: "relative", zIndex: 1 }}>
                  <AssistantRow
                    text={found ? "似た感覚の感想が見つかりました" : "近い感覚の曲を探しています…"}
                    dimText={!found}
                  >
                    {found ? (
                      <ResultDeck
                        frame={frame}
                        landAt={LAND_AT}
                        arts={[SONGS.lighthouse.art, SONGS.mirror.art, SONGS.slowMotion.art]}
                        hideTop={isTransitioning}
                      />
                    ) : null}
                  </AssistantRow>
                </div>
              </div>
            </ChatScreen>
          </div>
        ) : null}

        {/* リール画面（アートワーク中心から柔らかい円マスクで広がる） */}
        {showReel ? (
          <div style={{ position: "absolute", inset: 0, ...reelMaskStyle }}>
            <ReelSlide
              post={REEL_POST}
              frame={frame - OPEN_START - 4}
              index={0}
              total={3}
              hideArt={isTransitioning}
            />
          </div>
        ) : null}

        {/* 本番 View Transition の reel-hero：ResultDeck の先頭ジャケットがそのままリールヘッダーへ飛ぶ */}
        {isTransitioning ? (
          <div
            style={{
              ...artStyle(SONGS.lighthouse.art, heroSize, heroRadius),
              position: "absolute",
              left: heroX,
              top: heroY,
              zIndex: 20,
              boxShadow:
                "0 14px 34px rgba(0, 0, 0, 0.65), inset 0 0 0 1px rgba(255, 255, 255, 0.14)",
              transform: `rotate(${heroRotate.toFixed(2)}deg)`,
            }}
          />
        ) : null}
      </Phone>
    </Camera>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <DepthOfField
        focus={mix(0.5, 0.48, camToReel)}
        band={mix(0.38, 0.44, camToReel)}
        blur={8}
        angle={rotZ}
        render={scene}
      />
      <Vignette
        strength={0.88}
        topDark={mix(0.5, 0.42, camToReel)}
        bottomDark={mix(0.58, 0.62, camToReel)}
      />
    </AbsoluteFill>
  );
}
