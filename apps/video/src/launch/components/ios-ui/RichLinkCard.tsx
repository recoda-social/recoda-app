import { Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../../data/script";

interface RichLinkCardProps {
  coverPath: string;
  trackTitle: string;
  artistOrDomain: string;
  isPlaying?: boolean;
  tapFrame?: number;
}

export function RichLinkCard({
  coverPath,
  trackTitle,
  artistOrDomain,
  isPlaying = false,
  tapFrame,
}: RichLinkCardProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const cardSize = isVertical ? 460 : 344;

  let cardScale = 1;
  if (tapFrame !== undefined && frame >= tapFrame && frame < tapFrame + 8) {
    cardScale = interpolate(frame, [tapFrame, tapFrame + 3, tapFrame + 8], [1, 0.975, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  return (
    <div
      style={{
        width: cardSize,
        borderRadius: isVertical ? 28 : 22,
        overflow: "hidden",
        backgroundColor: COLORS.iosCardFooterBg,
        transform: `scale(${cardScale})`,
        transformOrigin: "center center",
      }}
    >
      <div style={{ width: cardSize, height: cardSize, overflow: "hidden" }}>
        <Img
          src={staticFile(coverPath)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      </div>

      <div
        style={{
          padding: isVertical ? "22px 26px" : "16px 20px",
          backgroundColor: COLORS.iosCardFooterBg,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: isVertical ? 29 : 22,
              fontWeight: 700,
              color: "#000000",
              lineHeight: 1.25,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {trackTitle}
          </div>
          <div
            style={{
              fontSize: isVertical ? 23 : 18,
              color: COLORS.iosCardSubtitle,
              marginTop: 4,
              lineHeight: 1.2,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {artistOrDomain}
          </div>
        </div>

        <div
          style={{
            width: isVertical ? 60 : 46,
            height: isVertical ? 60 : 46,
            borderRadius: "50%",
            backgroundColor: isPlaying ? COLORS.iosActiveDark : "#DCDCE2",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {isPlaying ? (
            <svg
              width={isVertical ? 22 : 17}
              height={isVertical ? 22 : 17}
              viewBox="0 0 14 14"
              fill="#FFFFFF"
            >
              <rect x="2.5" y="2" width="3.2" height="10" rx="1" />
              <rect x="8.3" y="2" width="3.2" height="10" rx="1" />
            </svg>
          ) : (
            <svg
              width={isVertical ? 22 : 17}
              height={isVertical ? 22 : 17}
              viewBox="0 0 14 14"
              fill="#3A3A3C"
            >
              <path d="M3.8 2.2L11.8 7L3.8 11.8V2.2Z" />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
