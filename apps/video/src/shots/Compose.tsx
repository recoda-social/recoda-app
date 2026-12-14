import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Camera, DepthOfField, Vignette } from "../film/Film";
import { easeInOutLong, mix, progress } from "../motion";
import { Phone } from "../phone/Phone";
import { SONGS } from "../theme";
import { SHOTS } from "../timeline";
import { TYPING_FRAMES, typingAt } from "../typing";
import { ChatScreen, ComposerDock, Welcome } from "../ui/chat";
import { Keyboard } from "../ui/Keyboard";
import { StatusBar } from "../ui/StatusBar";

/**
 * 画面の座標軸：横軸 = X 軸（rotateX）、縦軸 = Y 軸（rotateY）、面内 = Z 軸（rotateZ）。
 * 縦軸回転（rotateY）は 0 に固定し、冒頭で横軸（rotateX）だけ奥へ倒してから入力を始める。
 */
const TILT_FRAMES = 32; // 約 1.07 秒かけて横軸で奥に回転
const TYPING_START = 36; // 回転が落ち着いてから打ち始め
const SEND_AT = TYPING_START + TYPING_FRAMES + 16; // 152f (5.07s) -> duration 177f (5.90s), 送信後 0.83 秒でカット

/** 入力：正面に近い角度から横軸でゆっくり奥へ倒し（v4 の見下ろし角）、約 130 字の感想の末尾を打ち切って送る。 */
export function Compose() {
  const frame = useCurrentFrame();
  const tilt = progress(frame, 0, TILT_FRAMES, easeInOutLong);
  const drift = progress(frame, TILT_FRAMES, SHOTS.compose.duration);
  const typing = typingAt(frame - TYPING_START);
  const sent = frame >= SEND_AT;

  // 以前の初期角度（rotateX(-24deg) rotateY(12deg) rotateZ(5deg)）から、
  // 今の最終角度（横軸で奥へ倒した v4 見下ろし角：rotateX(28deg) rotateY(0deg) rotateZ(0deg)）へゆっくり移行する。
  // 打ち始め時点ではキーボードは最上段 1 列だけ見える高さに置き、入力しながらゆっくり上へ送って 2 列目まで見せる。
  const rotX = mix(-24, 28, tilt);
  const rotY = mix(12, 0, tilt);
  const rotZ = mix(5, 0, tilt);
  const posX = mix(24, 0, tilt);
  const posY = mix(-120, -65, tilt) + mix(0, -130, drift);
  const transform = `translate3d(${posX}px, ${posY}px, 0) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg)`;

  const scene = () => (
    <Camera transform={transform} perspective={2100}>
      <Phone zoom={2.82} depthX={0} depthY={9} glareAngle={180}>
        <ChatScreen>
          <StatusBar />
          <div style={{ flexGrow: 1, overflow: "hidden" }}>
            <Welcome />
          </div>
          <ComposerDock
            state={{
              song: SONGS.posted,
              committed: typing.committed,
              composing: sent ? "" : typing.composing,
              focused: true,
              frame,
              sent,
            }}
          />
          <Keyboard
            candidates={sent ? [] : typing.candidates}
            choosing={sent ? false : typing.choosing}
            pressedKey={sent ? null : typing.pressedKey}
          />
        </ChatScreen>
      </Phone>
    </Camera>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* ピントの芯を入力欄の文章（画面中央やや上〜中央）に合わせ、キーボード下段だけ自然にぼかす */}
      <DepthOfField
        focus={mix(0.47, 0.37, drift)}
        band={0.32}
        blur={9}
        angle={rotZ}
        render={scene}
      />
      <Vignette strength={0.86} topDark={0.3} bottomDark={0.72} />
    </AbsoluteFill>
  );
}
