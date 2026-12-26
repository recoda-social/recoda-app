import { Composition } from "remotion";
import { RecodaLaunchVideo } from "./launch/RecodaLaunchVideo";
import {
  FPS as LAUNCH_FPS,
  TOTAL_DURATION_IN_FRAMES as LAUNCH_TOTAL_FRAMES,
} from "./launch/types/timeline";
import { RecodaIntro } from "./RecodaIntro";
import { FPS, TOTAL_FRAMES, VIDEO_HEIGHT, VIDEO_WIDTH } from "./timeline";

export function RemotionRoot() {
  return (
    <>
      <Composition
        id="RecodaIntro"
        component={RecodaIntro}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={VIDEO_WIDTH}
        height={VIDEO_HEIGHT}
      />
      <Composition
        id="RecodaLaunchVideo"
        component={RecodaLaunchVideo}
        durationInFrames={LAUNCH_TOTAL_FRAMES}
        fps={LAUNCH_FPS}
        width={1920}
        height={1080}
      />
      <Composition
        id="RecodaLaunchVideoVertical"
        component={RecodaLaunchVideo}
        durationInFrames={LAUNCH_TOTAL_FRAMES}
        fps={LAUNCH_FPS}
        width={1080}
        height={1920}
      />
    </>
  );
}
