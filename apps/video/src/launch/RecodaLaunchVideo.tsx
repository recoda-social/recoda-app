import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { useLaunchFonts } from "../fonts";
import { Scene01DarkShelfCut } from "./scenes/Scene01DarkShelfCut";
import { Scene02DarkGridZoomOut } from "./scenes/Scene02DarkGridZoomOut";
import { Scene03NotificationToThread } from "./scenes/Scene03NotificationToThread";
import { Scene06IosSwipeThreads } from "./scenes/Scene06IosSwipeThreads";
import { Scene07RecodaLiveCapture } from "./scenes/Scene07RecodaLiveCapture";
import { Scene08OutroLogo } from "./scenes/Scene08OutroLogo";
import { TIMELINE } from "./types/timeline";

export function RecodaLaunchVideo() {
  useLaunchFonts();
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0C0E" }}>
      <Audio src={staticFile("launch-master.wav")} />
      <Sequence
        name="S01StreamingShelves"
        from={TIMELINE.S01.from}
        durationInFrames={TIMELINE.S01.durationInFrames}
      >
        <Scene01DarkShelfCut />
      </Sequence>

      <Sequence
        name="S02StreamingWallZoomOut"
        from={TIMELINE.S02.from}
        durationInFrames={TIMELINE.S02.durationInFrames}
      >
        <Scene02DarkGridZoomOut />
      </Sequence>

      <Sequence
        name="S03NotificationToThread"
        from={TIMELINE.S03.from}
        durationInFrames={TIMELINE.S03.durationInFrames}
      >
        <Scene03NotificationToThread />
      </Sequence>

      <Sequence
        name="S06IosSwipeThreads"
        from={TIMELINE.S06.from}
        durationInFrames={TIMELINE.S06.durationInFrames}
      >
        <Scene06IosSwipeThreads />
      </Sequence>

      <Sequence
        name="S07RecodaLiveCapture"
        from={TIMELINE.S07.from}
        durationInFrames={TIMELINE.S07.durationInFrames}
      >
        <Scene07RecodaLiveCapture />
      </Sequence>

      <Sequence
        name="S08OutroLogo"
        from={TIMELINE.S08.from}
        durationInFrames={TIMELINE.S08.durationInFrames}
      >
        <Scene08OutroLogo />
      </Sequence>
    </AbsoluteFill>
  );
}
