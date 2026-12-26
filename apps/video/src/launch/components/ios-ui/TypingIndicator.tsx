import { useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../../data/script";

export function TypingIndicator() {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const scale = isVertical ? 1.22 : 1;

  const dotOpacity = (phaseOffset: number) => {
    const wave = Math.sin((frame / 18) * Math.PI * 2 - phaseOffset);
    return 0.35 + ((wave + 1) / 2) * 0.65;
  };

  return (
    <div
      style={{
        position: "relative",
        width: 98,
        height: 54,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transform: `scale(${scale})`,
        transformOrigin: "left center",
      }}
    >
      {/* Main rounded pill */}
      <div
        style={{
          width: 94,
          height: 52,
          borderRadius: 26,
          backgroundColor: COLORS.iosIncomingBg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        }}
      >
        {[0, 0.9, 1.8].map((offset) => (
          <div
            key={offset}
            style={{
              width: 11,
              height: 11,
              borderRadius: "50%",
              backgroundColor: COLORS.iosTypingDot,
              opacity: dotOpacity(offset),
            }}
          />
        ))}
      </div>

      {/* Authentic iOS thought-bubble trailing circles */}
      <div
        style={{
          position: "absolute",
          left: 3,
          bottom: -3,
          width: 15,
          height: 15,
          borderRadius: "50%",
          backgroundColor: COLORS.iosIncomingBg,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -8,
          bottom: -10,
          width: 8,
          height: 8,
          borderRadius: "50%",
          backgroundColor: COLORS.iosIncomingBg,
        }}
      />
    </div>
  );
}
