import { Img, staticFile } from "remotion";
import { COLORS, FONT_STACK } from "../../data/script";
import type { CoverSpec } from "../../data/script";

interface StreamingCoverProps {
  cover: CoverSpec;
  size: number;
  borderRadius?: number;
}

const MOSAIC_OPACITIES = [
  0.96, 0.88, 0.72, 0.56, 0.42, 0.92, 0.82, 0.68, 0.52, 0.36, 0.86, 0.76, 0.62, 0.46, 0.3, 0.8, 0.7,
  0.54, 0.4, 0.24, 0.74, 0.64, 0.48, 0.34, 0.2,
] as const;

export function StreamingCover({ cover, size, borderRadius = 10 }: StreamingCoverProps) {
  const baseStyle = {
    width: size,
    height: size,
    borderRadius,
    overflow: "hidden" as const,
    position: "relative" as const,
    flexShrink: 0,
    border: `1px solid ${COLORS.lightBorder}`,
    boxShadow: "0 2px 10px rgba(0, 0, 0, 0.07)",
    fontFamily: FONT_STACK,
    boxSizing: "border-box" as const,
  };

  if (cover.kind === "artwork") {
    return (
      <div style={baseStyle}>
        <Img
          src={staticFile(cover.src)}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      </div>
    );
  }

  if (cover.kind === "mix") {
    const pad = Math.max(8, Math.round(size * 0.08));
    return (
      <div style={baseStyle}>
        <Img
          src={staticFile(cover.src)}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.12) 48%, rgba(0,0,0,0.72) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: pad,
            left: pad,
            padding: `${Math.max(2, Math.round(size * 0.015))}px ${Math.max(5, Math.round(size * 0.04))}px`,
            borderRadius: 4,
            backgroundColor: cover.accentColor,
            color: "#FFFFFF",
            fontSize: Math.max(8, Math.round(size * 0.055)),
            fontWeight: 700,
            letterSpacing: "0.08em",
            lineHeight: 1.2,
          }}
        >
          {cover.badge}
        </div>
        <div
          style={{
            position: "absolute",
            left: pad,
            right: pad,
            bottom: pad,
            color: "#FFFFFF",
            fontSize: Math.max(12, Math.round(size * 0.13)),
            fontWeight: 800,
            letterSpacing: "-0.03em",
            lineHeight: 1.05,
            textShadow: "0 2px 8px rgba(0,0,0,0.35)",
          }}
        >
          {cover.headline}
        </div>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: Math.max(3, Math.round(size * 0.025)),
            backgroundColor: cover.accentColor,
          }}
        />
      </div>
    );
  }

  if (cover.kind === "top100") {
    const pad = Math.max(8, Math.round(size * 0.075));
    const [c0, c1, c2] = cover.palette;
    return (
      <div
        style={{
          ...baseStyle,
          background: `linear-gradient(135deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`,
        }}
      >
        {/* Pixelated gradient tile grid inspired by Apple Music Top 100 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            gridTemplateRows: "repeat(5, 1fr)",
          }}
        >
          {MOSAIC_OPACITIES.map((op, idx) => (
            <div
              key={`${cover.region}-${idx}`}
              style={{
                backgroundColor: idx % 2 === 0 ? c0 : c1,
                opacity: op * 0.55,
                borderRight: "1px solid rgba(255,255,255,0.06)",
                borderBottom: "1px solid rgba(255,255,255,0.06)",
              }}
            />
          ))}
        </div>

        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            padding: pad,
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            color: "#FFFFFF",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span
              style={{
                fontSize: Math.max(9, Math.round(size * 0.095)),
                fontWeight: 700,
                letterSpacing: "-0.02em",
                opacity: 0.95,
              }}
            >
              {cover.label}
            </span>
            <span
              style={{
                fontSize: Math.max(8, Math.round(size * 0.07)),
                fontWeight: 600,
                opacity: 0.9,
              }}
            >
              ♪ Music
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <div
              style={{
                fontSize: Math.max(10, Math.round(size * 0.115)),
                fontWeight: 700,
                letterSpacing: "-0.02em",
                lineHeight: 1.1,
              }}
            >
              {cover.region}
            </div>
            {cover.year && (
              <div
                style={{
                  fontSize: Math.max(18, Math.round(size * 0.28)),
                  fontWeight: 800,
                  letterSpacing: "-0.04em",
                  lineHeight: 0.92,
                  marginTop: Math.max(2, Math.round(size * 0.015)),
                }}
              >
                {cover.year}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // kind === "top50"
  const pad = Math.max(8, Math.round(size * 0.08));
  return (
    <div
      style={{
        ...baseStyle,
        background: cover.gradient,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: pad,
        color: "#FFFFFF",
      }}
    >
      <div
        style={{
          fontSize: Math.max(14, Math.round(size * 0.175)),
          fontWeight: 800,
          letterSpacing: "-0.03em",
          lineHeight: 1.05,
        }}
      >
        {cover.title}
      </div>
      <div
        style={{
          width: "52%",
          height: 1.5,
          backgroundColor: "rgba(255,255,255,0.4)",
          margin: `${Math.max(4, Math.round(size * 0.05))}px 0`,
        }}
      />
      <div
        style={{
          fontSize: Math.max(8, Math.round(size * 0.075)),
          fontWeight: 700,
          letterSpacing: "0.2em",
          opacity: 0.92,
        }}
      >
        {cover.region}
      </div>
    </div>
  );
}
