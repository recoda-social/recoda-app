import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../../data/script";
import type { IosThreadData } from "../../types/timeline";
import { RichLinkCard } from "./RichLinkCard";
import { TapbackBadge } from "./TapbackBadge";
import { TypingIndicator } from "./TypingIndicator";

interface BubbleStackProps {
  thread: IosThreadData;
  /** Frame when 1st incoming bubble appears (default: 0) */
  firstBubbleFrame?: number;
  /** Optional frame when typing indicator appears below 1st bubble (hidden once 2nd bubble arrives) */
  typingStartFrame?: number;
  /** Frame when 2nd incoming bubble & RichLink appear (default: 0) */
  secondBubbleFrame?: number;
  /** Frame when Tapback appears (default: 0) */
  tapbackFrame?: number;
  /** Frame when RichLink play button switches to playing state */
  playTapFrame?: number;
  /** Frame when outgoing blue reply appears (default: 0) */
  outgoingFrame?: number;
  /** Disable entrance spring (useful for already-settled swiped cards) */
  instant?: boolean;
}

function TailLeft() {
  return (
    <svg
      width="14"
      height="16"
      viewBox="0 0 14 16"
      fill={COLORS.iosIncomingBg}
      style={{ position: "absolute", left: -6, bottom: 0 }}
    >
      <path d="M6 0C6 7.5 4.2 12.2 0 15.5C5.2 15.8 10.2 14.1 13.5 11.2L6 0Z" />
    </svg>
  );
}

function TailRight() {
  return (
    <svg
      width="14"
      height="16"
      viewBox="0 0 14 16"
      fill={COLORS.iosBlue}
      style={{ position: "absolute", right: -6, bottom: 0 }}
    >
      <path d="M8 0C8 7.5 9.8 12.2 14 15.5C8.8 15.8 3.8 14.1 0.5 11.2L8 0Z" />
    </svg>
  );
}

export function BubbleStack({
  thread,
  firstBubbleFrame = 0,
  typingStartFrame,
  secondBubbleFrame = 0,
  tapbackFrame = 0,
  playTapFrame,
  outgoingFrame = 0,
  instant = false,
}: BubbleStackProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const bubbleFontSize = isVertical ? 36 : 28;
  const bubblePadPrimary = isVertical ? "22px 30px" : "18px 24px";
  const bubblePadSecondary = isVertical ? "20px 30px" : "16px 24px";
  const bubbleRadius = isVertical ? 32 : 26;
  const stackGap = isVertical ? 18 : 14;

  const animateIn = (startFrame: number) => {
    if (instant) {
      return { opacity: 1, translateY: 0, scale: 1, visible: true };
    }
    if (frame < startFrame) {
      return { opacity: 0, translateY: 14, scale: 0.94, visible: false };
    }
    const prog = spring({
      frame: frame - startFrame,
      fps,
      config: { damping: 14, stiffness: 280, mass: 0.6 },
    });
    return {
      opacity: Math.min(1, prog * 1.5),
      translateY: (1 - prog) * 14,
      scale: 0.94 + prog * 0.06,
      visible: true,
    };
  };

  const b1 = animateIn(firstBubbleFrame);
  const b2 = animateIn(secondBubbleFrame);
  const out = animateIn(outgoingFrame);
  const isPlaying = playTapFrame !== undefined && frame >= playTapFrame;

  const showTyping =
    !instant &&
    typingStartFrame !== undefined &&
    frame >= typingStartFrame &&
    frame < secondBubbleFrame;
  const typingAnim = typingStartFrame !== undefined ? animateIn(typingStartFrame) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: stackGap }}>
      {/* Incoming Bubble 1 */}
      <div
        style={{
          alignSelf: "flex-start",
          maxWidth: isVertical ? "90%" : "88%",
          backgroundColor: COLORS.iosIncomingBg,
          color: COLORS.iosIncomingText,
          padding: bubblePadPrimary,
          borderRadius: bubbleRadius,
          fontSize: bubbleFontSize,
          fontWeight: 500,
          lineHeight: 1.44,
          letterSpacing: "-0.015em",
          opacity: b1.opacity,
          transformOrigin: "bottom left",
          transform: `translateY(${b1.translateY}px) scale(${b1.scale.toFixed(4)})`,
        }}
      >
        {thread.incoming[0]}
      </div>

      {/* Incoming Bubble 2 + Rich Link (with TypingIndicator occupying the slot before 2nd bubble arrives) */}
      <div
        style={{ position: "relative", display: "flex", flexDirection: "column", gap: stackGap }}
      >
        {showTyping && typingAnim && (
          <div
            style={{
              position: "absolute",
              top: 4,
              left: 0,
              opacity: typingAnim.opacity,
              transform: `translateY(${typingAnim.translateY}px)`,
            }}
          >
            <TypingIndicator />
          </div>
        )}

        {/* Incoming Bubble 2 (bottom-left tail + optional Tapback) */}
        <div
          style={{
            alignSelf: "flex-start",
            position: "relative",
            maxWidth: "85%",
            marginTop: -4,
            opacity: b2.opacity,
            transformOrigin: "bottom left",
            transform: `translateY(${b2.translateY}px) scale(${b2.scale.toFixed(4)})`,
          }}
        >
          <div
            style={{
              position: "relative",
              backgroundColor: COLORS.iosIncomingBg,
              color: COLORS.iosIncomingText,
              padding: bubblePadSecondary,
              borderRadius: bubbleRadius,
              fontSize: bubbleFontSize,
              fontWeight: 500,
              lineHeight: 1.42,
              letterSpacing: "-0.015em",
            }}
          >
            {thread.incoming[1]}
            <TailLeft />
          </div>
          {thread.tapback && (
            <TapbackBadge type={thread.tapback} appearFrame={instant ? 0 : tapbackFrame} />
          )}
        </div>

        {/* Rich Link Music Card */}
        <div
          style={{
            alignSelf: "flex-start",
            marginTop: 2,
            opacity: b2.opacity,
            transformOrigin: "bottom left",
            transform: `translateY(${b2.translateY}px) scale(${b2.scale.toFixed(4)})`,
          }}
        >
          <RichLinkCard
            coverPath={thread.coverPath}
            trackTitle={thread.trackTitle}
            artistOrDomain={thread.artistOrDomain}
            isPlaying={isPlaying}
            tapFrame={playTapFrame}
          />
        </div>
      </div>

      {/* Optional Outgoing Short Blue Reply */}
      {thread.outgoingReply && (
        <div
          style={{
            alignSelf: "flex-end",
            marginTop: 8,
            position: "relative",
            maxWidth: "80%",
            opacity: out.opacity,
            transformOrigin: "bottom right",
            transform: `translateY(${out.translateY}px) scale(${out.scale.toFixed(4)})`,
          }}
        >
          <div
            style={{
              position: "relative",
              backgroundColor: COLORS.iosBlue,
              color: COLORS.white,
              padding: bubblePadSecondary,
              borderRadius: bubbleRadius,
              fontSize: bubbleFontSize,
              lineHeight: 1.4,
              fontWeight: 500,
              letterSpacing: "-0.015em",
            }}
          >
            {thread.outgoingReply}
            <TailRight />
          </div>
        </div>
      )}
    </div>
  );
}
