import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { easeInOutLong, easeOut, mix, progress } from "../../motion";
import { BubbleStack } from "../components/ios-ui/BubbleStack";
import { ChatColumn } from "../components/ios-ui/ChatColumn";
import { COLORS, FONT_STACK, IOS_THREADS } from "../data/script";

// Local frames inside Scene03NotificationToThread (195f = 6.50s @ 30fps):
//   0..30f:   Black screen, centered "By who?" (starts on exact 120 BPM downbeat 420f = 14.00s)
//   30..64f:  iOS message notification banner springs down from top
//   64..70f:  Notification banner tap press (scale 0.965)
//   70..88f:  Morph: notification card expands into full white iOS message screen,
//             1st incoming bubble lands in ChatColumn
//   90..114f: Typing indicator bounces below 1st bubble (0.80s)
//   114f:     2nd incoming bubble + Rich Link music card arrive
//   150f:     Blue Tapback "!!" pops in (exact beat 570f = 19.00s)
//   180f:     Rich Link play button tapped on EXACT Bar Beat 1 (600f = 20.00s, triggers Track B) -> swipes at 195f (615f = Beat 2)
const NOTIF_ENTER = 30;
const NOTIF_TAP = 64;
const MORPH_START = 70;
const MORPH_END = 88;
const TYPING_START = 90;
const SECOND_BUBBLE = 114;
const TAPBACK_FRAME = 150;
const PLAY_TAP_FRAME = 180;

function IMessageIcon({ size }: { size: number }) {
  const iconSvg = Math.round(size * 0.57);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        background: "linear-gradient(180deg, #5BF675 0%, #24C946 100%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <svg width={iconSvg} height={iconSvg} viewBox="0 0 24 24" fill="#FFFFFF">
        <path d="M12 3.5C6.9 3.5 2.8 6.9 2.8 11.1C2.8 13.5 4.1 15.6 6.2 17C5.9 18.4 5.1 19.6 4.9 19.9C4.7 20.1 4.9 20.4 5.2 20.4C6.9 20.3 8.5 19.4 9.3 18.7C10.2 18.9 11.1 19 12 19C17.1 19 21.2 15.6 21.2 11.4C21.2 7.2 17.1 3.5 12 3.5Z" />
      </svg>
    </div>
  );
}

export function Scene03NotificationToThread() {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const thread = IOS_THREADS[0];

  // Notification banner resting geometry (scaled for 1080p mobile readability)
  const bannerW = isVertical ? Math.round(width * 0.91) : 680;
  const bannerH = isVertical ? 178 : 128;
  const bannerTop = isVertical ? 116 : 64;
  const bannerLeft = (width - bannerW) / 2;

  // 1) Notification drop-in spring
  const enterSpring =
    frame >= NOTIF_ENTER
      ? spring({
          frame: frame - NOTIF_ENTER,
          fps,
          config: { damping: 16, stiffness: 210, mass: 0.72 },
        })
      : 0;
  const dropY = mix(-bannerH - 40, 0, enterSpring);

  // 2) Tap press just before morph
  const tapScale =
    frame >= NOTIF_TAP && frame < MORPH_START
      ? interpolate(frame, [NOTIF_TAP, NOTIF_TAP + 3, MORPH_START], [1, 0.965, 0.985], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  // 3) Morph from notification banner -> full-bleed white chat screen
  const morphT = progress(frame, MORPH_START, MORPH_END, easeInOutLong);
  const morphActive = frame >= MORPH_START;

  const cardLeft = mix(bannerLeft, 0, morphT);
  const cardTop = mix(bannerTop + dropY, 0, morphT);
  const cardW = mix(bannerW, width, morphT);
  const cardH = mix(bannerH, height, morphT);
  const cardRadius = mix(isVertical ? 34 : 24, 0, morphT);

  // Notification inner content fades out quickly as card opens
  const notifContentOpacity = 1 - progress(frame, MORPH_START, MORPH_START + 8, easeOut);

  // Chat screen content reveals smoothly during second half of morph
  const chatReveal = progress(frame, MORPH_START + 6, MORPH_END, easeOut);
  const chatSlideY = mix(-36, 0, chatReveal);

  // "By who?" recedes as notification expands
  const byWhoOpacity = 1 - progress(frame, MORPH_START, MORPH_START + 12, easeOut);
  const byWhoScale = mix(1, 0.94, morphT);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.darkBg, fontFamily: FONT_STACK }}>
      {/* "By who?" silence text on dark background */}
      {byWhoOpacity > 0.001 && (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            opacity: byWhoOpacity,
            transform: `scale(${byWhoScale.toFixed(4)})`,
          }}
        >
          <div
            style={{
              fontSize: isVertical ? 84 : 100,
              fontWeight: 600,
              color: COLORS.darkTextPrimary,
              letterSpacing: "-0.03em",
            }}
          >
            By who?
          </div>
        </AbsoluteFill>
      )}

      {/* Morphing Notification Card -> Full White iOS Message Screen */}
      {frame >= NOTIF_ENTER && (
        <div
          style={{
            position: "absolute",
            left: cardLeft,
            top: cardTop,
            width: cardW,
            height: cardH,
            borderRadius: cardRadius,
            backgroundColor: morphT > 0.5 ? COLORS.white : "rgba(255, 255, 255, 0.95)",
            boxShadow:
              morphT < 0.95
                ? `0 18px 48px rgba(0, 0, 0, ${(0.38 * (1 - morphT)).toFixed(3)})`
                : "none",
            overflow: "hidden",
            transform: morphActive ? undefined : `scale(${tapScale.toFixed(4)})`,
            transformOrigin: "center center",
          }}
        >
          {/* Notification banner interior (visible before & at start of morph) */}
          {notifContentOpacity > 0.001 && (
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: bannerW,
                height: bannerH,
                padding: isVertical ? "24px 28px" : "18px 22px",
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                gap: isVertical ? 24 : 18,
                opacity: notifContentOpacity,
              }}
            >
              <IMessageIcon size={isVertical ? 76 : 58} />
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: isVertical ? 6 : 4,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <span
                    style={{
                      fontSize: isVertical ? 31 : 22,
                      fontWeight: 700,
                      color: "#000000",
                      letterSpacing: "-0.015em",
                    }}
                  >
                    Ren
                  </span>
                  <span style={{ fontSize: isVertical ? 24 : 17, color: "#8E8E93" }}>今</span>
                </div>
                <div
                  style={{
                    fontSize: isVertical ? 28 : 20,
                    lineHeight: 1.34,
                    color: "#1C1C1E",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {thread.incoming[0]}
                </div>
              </div>
            </div>
          )}

          {/* Full iOS Message Thread (reveals inside morphing container, exact match with S06 Thread 1) */}
          {chatReveal > 0.001 && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                opacity: chatReveal,
                transform: `translateY(${chatSlideY.toFixed(2)}px)`,
              }}
            >
              <ChatColumn verticalAlign="center">
                <BubbleStack
                  thread={thread}
                  firstBubbleFrame={0}
                  typingStartFrame={TYPING_START}
                  secondBubbleFrame={SECOND_BUBBLE}
                  tapbackFrame={TAPBACK_FRAME}
                  playTapFrame={PLAY_TAP_FRAME}
                />
              </ChatColumn>
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
}
