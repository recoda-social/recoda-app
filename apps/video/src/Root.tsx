import { Composition } from "remotion";
import { RecodaIntro } from "./RecodaIntro";
import { FPS, TOTAL_FRAMES, VIDEO_HEIGHT, VIDEO_WIDTH } from "./timeline";

export function RemotionRoot() {
  return (
    <Composition
      id="RecodaIntro"
      component={RecodaIntro}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
    />
  );
}
