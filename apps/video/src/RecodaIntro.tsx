import { AbsoluteFill, Sequence } from "remotion";
import { AudioTrack } from "./AudioTrack";
import { Grain } from "./film/Film";
import { useFonts } from "./fonts";
import { Compose } from "./shots/Compose";
import { Hook } from "./shots/Hook";
import { Lockup } from "./shots/Lockup";
import { Searching } from "./shots/Searching";
import { SHOTS } from "./timeline";

/** Recoda の紹介動画（21 秒）。ショット間はハードカット、検索結果→感想画面は本番と同じアートワーク起点の連続トランジション。 */
export function RecodaIntro() {
  useFonts();
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <Sequence name="Hook" from={SHOTS.hook.from} durationInFrames={SHOTS.hook.duration}>
        <Hook />
      </Sequence>
      <Sequence name="Compose" from={SHOTS.compose.from} durationInFrames={SHOTS.compose.duration}>
        <Compose />
      </Sequence>
      <Sequence
        name="SearchingToReel"
        from={SHOTS.searching.from}
        durationInFrames={SHOTS.searching.duration}
      >
        <Searching />
      </Sequence>
      <Sequence name="Lockup" from={SHOTS.lockup.from} durationInFrames={SHOTS.lockup.duration}>
        <Lockup />
      </Sequence>
      <Grain />
      <AudioTrack />
    </AbsoluteFill>
  );
}
