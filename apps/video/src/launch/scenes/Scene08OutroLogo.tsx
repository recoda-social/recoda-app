import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { headingFont } from "../../theme";
import { COLORS, FONT_STACK } from "../data/script";

export function Scene08OutroLogo() {
  const frame = useCurrentFrame();

  const opacity = interpolate(frame, [0, 14], [0, 1], {
    easing: Easing.out((t) => Easing.quad(t)),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const translateY = interpolate(frame, [0, 14], [8, 0], {
    easing: Easing.out((t) => Easing.quad(t)),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.white,
        justifyContent: "center",
        alignItems: "center",
        fontFamily: FONT_STACK,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 28,
          opacity,
          transform: `translateY(${translateY}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <Img
            src={staticFile("recoda-icon.png")}
            style={{
              width: 92,
              height: 92,
              borderRadius: 22,
              display: "block",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.08)",
            }}
          />

          <div
            style={{
              fontFamily: headingFont,
              fontSize: 98,
              fontWeight: 700,
              color: "#111111",
              letterSpacing: "-0.03em",
              lineHeight: 1,
            }}
          >
            Recoda
          </div>
        </div>

        <div
          style={{
            fontSize: 48,
            fontWeight: 500,
            color: "#6E6E73",
            letterSpacing: "-0.015em",
          }}
        >
          Music, by people.
        </div>
      </div>
    </AbsoluteFill>
  );
}
