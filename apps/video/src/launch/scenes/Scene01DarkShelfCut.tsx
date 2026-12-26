import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, FONT_STACK } from "../data/script";

// Beat-locked to Track A (120.00 BPM = 15f/beat, 30f/downbeat, 60f/bar):
//   0..30f:   2-beat (1.00s) centered caret lead-in on clean white canvas
//   30..270f: 4 labels x 60f (1 exact bar = 2.00s each) = 240f
//     - Each label begins typing on exact Bar Beat 1 (30f, 90f, 150f, 210f)
//     - Caret disappears immediately when typing finishes
//     - Remaining beats hold cleanly for effortless reading
const LEAD_IN_FRAMES = 30;
const CUT_FRAMES = 60;

const LABELS = [
  { title: "Made For You", typeFrames: 18, desktopSize: 96, verticalSize: 88 },
  { title: "2026 Top Charts", typeFrames: 18, desktopSize: 92, verticalSize: 82 },
  {
    title: "Based on your recent listening",
    typeFrames: 24,
    desktopSize: 78,
    verticalSize: 60,
  },
  { title: "Autoplay · Up Next", typeFrames: 18, desktopSize: 92, verticalSize: 80 },
] as const;

export function Scene01DarkShelfCut() {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;

  const isLeadIn = frame < LEAD_IN_FRAMES;
  const activeFrame = Math.max(0, frame - LEAD_IN_FRAMES);

  let cutIndex: 0 | 1 | 2 | 3 = 0;
  if (activeFrame >= CUT_FRAMES * 3) {
    cutIndex = 3;
  } else if (activeFrame >= CUT_FRAMES * 2) {
    cutIndex = 2;
  } else if (activeFrame >= CUT_FRAMES) {
    cutIndex = 1;
  }

  const localFrame = activeFrame - cutIndex * CUT_FRAMES;
  const label = LABELS[cutIndex];

  const charCount = isLeadIn
    ? 0
    : Math.min(
        label.title.length,
        Math.floor(
          interpolate(localFrame, [0, label.typeFrames], [1, label.title.length + 0.01], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        ),
      );
  const typedText = label.title.slice(0, charCount);
  const showCaret = isLeadIn || localFrame <= label.typeFrames;
  // During lead-in, blink crisply on 8th-note grid (every 7.5f -> 8f); solid while typing
  const caretOpacity = isLeadIn ? (Math.floor(frame / 8) % 2 === 0 ? 1 : 0.2) : 1;
  const fontSize = isVertical ? label.verticalSize : label.desktopSize;
  const caretHeight = Math.round(fontSize * 0.92);
  const caretWidth = isVertical ? 4.5 : 5;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.lightBg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        paddingInline: isVertical ? 48 : 96,
        boxSizing: "border-box",
        fontFamily: FONT_STACK,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          fontSize,
          fontWeight: 700,
          color: COLORS.lightTextPrimary,
          letterSpacing: "-0.025em",
          lineHeight: 1.15,
          whiteSpace: "nowrap",
        }}
      >
        {typedText.length > 0 && <span>{typedText}</span>}
        {showCaret && (
          <span
            style={{
              display: "inline-block",
              width: caretWidth,
              height: caretHeight,
              marginLeft: typedText.length > 0 ? 6 : 0,
              borderRadius: 2.5,
              backgroundColor: COLORS.lightTextPrimary,
              opacity: caretOpacity,
            }}
          />
        )}
      </div>
    </AbsoluteFill>
  );
}
