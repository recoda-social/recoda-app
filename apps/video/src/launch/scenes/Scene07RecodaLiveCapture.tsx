import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { easeOut, mix, progress } from "../../motion";
import { RecodaLiveShowcase } from "../components/recoda-ui/RecodaLiveShowcase";
import { BRIDGE_COPY, COLORS, FONT_STACK } from "../data/script";

// S07 spans 300 frames (10.00s = 5 exact bars @ 120 BPM, 720..1020f):
//   0..45f:   Bar 3 Beat 1..3 — Bridge phrase "What if music felt like this?" holds
//   40..52f:  Bridge phrase recedes upward & fades out
//   45..60f:  Bar 3 Beat 4 — Recoda UI rises smoothly from below with spring
//   60..300f: Bar 4..7 — RecodaLiveShowcase beat-locked flow (240f = 4 exact bars!)
const BRIDGE_OUT_START = 40;
const BRIDGE_OUT_END = 52;
const PHONE_ENTER = 45;
const SHOWCASE_START = 60;

export function Scene07RecodaLiveCapture() {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  // Bridge copy entrance & exit
  const copyIn = progress(frame, 0, 12, easeOut);
  const copyOut = progress(frame, BRIDGE_OUT_START, BRIDGE_OUT_END, easeOut);
  const copyOpacity = copyIn * (1 - copyOut);
  const copyTranslateY = mix(10, 0, copyIn) + mix(0, -14, copyOut);
  const copyScale = mix(1, 0.97, copyOut);

  // Recoda phone frame entrance spring
  const phoneSpring =
    frame >= PHONE_ENTER
      ? spring({
          frame: frame - PHONE_ENTER,
          fps,
          config: { damping: 20, stiffness: 150, mass: 0.9 },
        })
      : 0;
  const phoneTranslateY = mix(72, 0, phoneSpring);
  const phoneScale = mix(0.95, 1, phoneSpring);
  const phoneOpacity = Math.min(1, phoneSpring * 1.5);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.white,
        justifyContent: "center",
        alignItems: "center",
        fontFamily: FONT_STACK,
      }}
    >
      {/* Bridge phrase */}
      {copyOpacity > 0.001 && (
        <div
          style={{
            position: "absolute",
            padding: "0 64px",
            textAlign: "center",
            fontSize: isVertical ? 66 : 82,
            fontWeight: 600,
            color: COLORS.lightTextPrimary,
            letterSpacing: "-0.03em",
            lineHeight: 1.15,
            opacity: copyOpacity,
            transform: `translateY(${copyTranslateY.toFixed(2)}px) scale(${copyScale.toFixed(4)})`,
          }}
        >
          {BRIDGE_COPY}
        </div>
      )}

      {/* Recoda live UI rising smoothly into frame */}
      {frame >= PHONE_ENTER && (
        <div
          style={{
            opacity: phoneOpacity,
            transform: `translateY(${phoneTranslateY.toFixed(2)}px) scale(${phoneScale.toFixed(4)})`,
          }}
        >
          <RecodaLiveShowcase startOffset={SHOWCASE_START} />
        </div>
      )}
    </AbsoluteFill>
  );
}
