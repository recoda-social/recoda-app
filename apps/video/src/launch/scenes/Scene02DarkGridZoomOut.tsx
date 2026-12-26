import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { easeInOutLong, progress } from "../../motion";
import { TiledStreamingWall } from "../components/streaming-ui/TiledStreamingWall";

export function Scene02DarkGridZoomOut() {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;

  // Zoom out over 0..115f, then hold cleanly on the final wall for ~1.2s (115..150f) before "By who?"
  // Vertical 9:16 stops at 1.54 so the 5-row grid fills top-to-bottom without empty bars
  const endScale = isVertical ? 1.54 : 1.2;
  const scale = interpolate(frame, [0, 115], [2.45, endScale], {
    easing: Easing.out((t) => Easing.cubic(t)),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const translateY = interpolate(frame, [0, 115], [32, -16], {
    easing: Easing.out((t) => Easing.quad(t)),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Artworks gradually fade & desaturate as the wall reveals itself, leaving algorithmic headings in focus
  const artworkFade = progress(frame, 28, 108, easeInOutLong);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#F2F2F7",
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          transform: `scale(${scale}) translateY(${translateY}px)`,
          transformOrigin: "center center",
        }}
      >
        <TiledStreamingWall artworkFade={artworkFade} />
      </div>
    </AbsoluteFill>
  );
}
