import { mix } from "../../../motion";
import { COLORS, FONT_STACK, STREAMING_WALL_PANELS } from "../../data/script";
import { StreamingCover } from "./StreamingCover";

export function TiledStreamingWall({ artworkFade = 0 }: { artworkFade?: number }) {
  // 5x5 dense wall of light-mode streaming recommendation shelves (staggered per row)
  const panels = Array.from({ length: 25 }, (_, i) => {
    const row = Math.floor(i / 5);
    const col = i % 5;
    const base = STREAMING_WALL_PANELS[(row * 3 + col) % STREAMING_WALL_PANELS.length];
    return { ...base, wallKey: `${base.id}-${i}` };
  });

  // As the camera pulls back, artworks desaturate & fade so only the algorithmic labels command the wall
  const coverOpacity = mix(1, 0.24, artworkFade);
  const coverSaturate = mix(1, 0.1, artworkFade);
  const titleScale = mix(1, 1.07, artworkFade);
  const subOpacity = mix(0.75, 1, artworkFade);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(5, 440px)",
        gridAutoRows: "238px",
        gap: 18,
        padding: 24,
        backgroundColor: "#F2F2F7",
        fontFamily: FONT_STACK,
      }}
    >
      {panels.map((panel) => (
        <div
          key={panel.wallKey}
          style={{
            backgroundColor: COLORS.lightBg,
            border: `1px solid ${COLORS.lightBorder}`,
            borderRadius: 16,
            padding: "16px 18px",
            boxSizing: "border-box",
            boxShadow: "0 2px 12px rgba(0, 0, 0, 0.04)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          {/* Section header — stays crisp & prominent as artworks fade */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                minWidth: 0,
                transform: `scale(${titleScale.toFixed(4)})`,
                transformOrigin: "left center",
              }}
            >
              <span
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  color: "#0F0F12",
                  letterSpacing: "-0.025em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {panel.sectionTitle}
              </span>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path
                  d="M6 3.5L10.5 8L6 12.5"
                  stroke={COLORS.lightTextMuted}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span
              style={{
                fontSize: 11.5,
                color: COLORS.lightTextMuted,
                flexShrink: 0,
                marginLeft: 8,
                opacity: mix(1, 0.35, artworkFade),
              }}
            >
              See All
            </span>
          </div>

          {/* 4 real artworks / chart covers — gradually desaturate & recede during zoom-out */}
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              gap: 10,
              opacity: coverOpacity,
              filter: `saturate(${coverSaturate.toFixed(3)})`,
            }}
          >
            {panel.covers.map((cover, idx) => (
              <div
                key={`${panel.wallKey}-c-${idx}`}
                style={{ display: "flex", flexDirection: "column", gap: 5 }}
              >
                <StreamingCover cover={cover} size={93} borderRadius={8} />
                <div
                  style={{
                    width: 68,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: "rgba(0, 0, 0, 0.14)",
                  }}
                />
                <div
                  style={{
                    width: 44,
                    height: 5,
                    borderRadius: 3,
                    backgroundColor: "rgba(0, 0, 0, 0.07)",
                  }}
                />
              </div>
            ))}
          </div>

          {/* Algorithmic sublabel */}
          <div
            style={{
              fontSize: 14.5,
              fontWeight: 500,
              color: COLORS.lightTextSecondary,
              letterSpacing: "0.01em",
              opacity: subOpacity,
            }}
          >
            {panel.sublabel}
          </div>
        </div>
      ))}
    </div>
  );
}
