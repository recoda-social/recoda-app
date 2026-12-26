import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../../data/script";

interface TapbackBadgeProps {
  type: "!!" | "heart";
  appearFrame?: number;
}

export function TapbackBadge({ type, appearFrame = 0 }: TapbackBadgeProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const badgeScale = isVertical ? 1.2 : 1;

  if (frame < appearFrame) {
    return null;
  }

  const scale =
    spring({
      frame: frame - appearFrame,
      fps,
      config: { damping: 12, stiffness: 260, mass: 0.7 },
    }) * badgeScale;

  return (
    <div
      style={{
        position: "absolute",
        top: -22,
        right: -18,
        transform: `scale(${scale})`,
        transformOrigin: "bottom left",
        zIndex: 10,
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: "50%",
          backgroundColor: COLORS.iosBlue,
          border: `3px solid ${COLORS.white}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: COLORS.white,
          fontWeight: 800,
          fontSize: 21,
          letterSpacing: "-0.06em",
          boxSizing: "border-box",
        }}
      >
        {type === "!!" ? (
          <span>!!</span>
        ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="#FFFFFF">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
        )}
      </div>
      {/* Trailing dots at bottom-left */}
      <div
        style={{
          position: "absolute",
          left: -1,
          bottom: -2,
          width: 11,
          height: 11,
          borderRadius: "50%",
          backgroundColor: COLORS.iosBlue,
          border: `2px solid ${COLORS.white}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -8,
          bottom: -9,
          width: 6,
          height: 6,
          borderRadius: "50%",
          backgroundColor: COLORS.iosBlue,
        }}
      />
    </div>
  );
}
