import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Camera, DepthOfField, Vignette } from "../film/Film";
import { easeOut, mix, progress } from "../motion";
import { Phone } from "../phone/Phone";
import { SONGS } from "../theme";
import { SHOTS } from "../timeline";
import {
  CalendarStrip,
  ChatScreen,
  ComposerDock,
  DayShelf,
  MiniPlayer,
  TopBar,
  Welcome,
} from "../ui/chat";
import { StatusBar } from "../ui/StatusBar";

/** Hook：端末の上端を斜め下から見上げる。ピントは再生中の曲の帯だけ。ゆっくり下へドリフトする。 */
export function Hook() {
  const frame = useCurrentFrame();
  const t = progress(frame, 0, SHOTS.hook.duration);
  const fadeIn = progress(frame, 0, 16, easeOut);
  const transform = `translate3d(${mix(-45, -15, t)}px, ${mix(840, 795, t)}px, 0) rotateX(26deg) rotateY(-18deg) rotateZ(-6deg)`;
  const scene = () => (
    <Camera transform={transform} perspective={2100}>
      <Phone zoom={2.95} depthX={-7} depthY={9} glareAngle={142}>
        <ChatScreen>
          <StatusBar />
          <TopBar />
          <MiniPlayer song={SONGS.posted} elapsed={83 + frame / 30} />
          <CalendarStrip />
          <DayShelf songs={[SONGS.posted, SONGS.lighthouse, SONGS.nour]} />
          <Welcome />
          <div style={{ flexGrow: 1 }} />
          <ComposerDock
            state={{ song: null, committed: "", composing: "", focused: false, frame }}
          />
        </ChatScreen>
      </Phone>
    </Camera>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: "#000", opacity: fadeIn }}>
      <DepthOfField focus={0.54} band={0.18} blur={9} angle={-6} render={scene} />
      <Vignette strength={0.9} topDark={0.45} bottomDark={0.82} />
    </AbsoluteFill>
  );
}
