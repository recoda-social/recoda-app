import { Audio, staticFile } from "remotion";

/** Lyria 生成の深夜アンビエント BGM のみ（カット同期済み・最後 1.55 秒無音）。効果音は付けない。 */
export function AudioTrack() {
  return <Audio src={staticFile("bgm.mp3")} />;
}
