import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, random, useCurrentFrame } from "remotion";

/** 端末を写すカメラ。perspective の中で、渡した transform で端末を置く。 */
export function Camera({
  transform,
  perspective = 2200,
  children,
}: {
  transform: string;
  perspective?: number;
  children: ReactNode;
}) {
  return (
    <AbsoluteFill style={{ perspective, perspectiveOrigin: "50% 50%" }}>
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          transformStyle: "preserve-3d",
        }}
      >
        <div style={{ transform, transformStyle: "preserve-3d" }}>{children}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

/**
 * 3 段階の光学的な被写界深度（シャープ → 中ボケ → 深ボケ）。
 * angle で端末の傾きにピント面を揃え、chromatic でボケ端の微かな色収差（v4 §8.1）を再現する。
 */
export function DepthOfField({
  focus,
  band,
  blur = 10,
  angle = 0,
  chromatic = false,
  render,
}: {
  focus: number;
  band: number;
  blur?: number;
  angle?: number;
  chromatic?: boolean;
  render: () => ReactNode;
}) {
  const dir = `${180 + angle}deg`;
  const sharpTop = (focus - band / 2) * 100;
  const sharpBot = (focus + band / 2) * 100;
  const sharpSoft = 9;

  const midTop = sharpTop - 10;
  const midBot = sharpBot + 10;
  const midSoft = 14;

  const sharpMask = `linear-gradient(${dir}, transparent ${sharpTop - sharpSoft}%, black ${sharpTop}%, black ${sharpBot}%, transparent ${sharpBot + sharpSoft}%)`;
  const midMask = `linear-gradient(${dir}, transparent ${midTop - midSoft}%, black ${midTop}%, black ${midBot}%, transparent ${midBot + midSoft}%)`;

  const sharpStyle: CSSProperties = { maskImage: sharpMask, WebkitMaskImage: sharpMask };
  const midStyle: CSSProperties = {
    filter: `blur(${Math.round(blur * 0.35 * 10) / 10}px)`,
    maskImage: midMask,
    WebkitMaskImage: midMask,
  };

  return (
    <AbsoluteFill>
      {/* 遠景・近景の深いボケ */}
      <AbsoluteFill style={{ filter: `blur(${blur}px)` }}>{render()}</AbsoluteFill>
      {chromatic ? (
        <AbsoluteFill
          style={{
            filter: `blur(${blur}px)`,
            opacity: 0.14,
            transform: "translate(2px, 1px)",
            mixBlendMode: "screen",
          }}
        >
          {render()}
        </AbsoluteFill>
      ) : null}
      {/* 中間ボケ（境界の二重像を消す） */}
      <AbsoluteFill style={midStyle}>{render()}</AbsoluteFill>
      {/* ピントの芯 */}
      <AbsoluteFill style={sharpStyle}>{render()}</AbsoluteFill>
    </AbsoluteFill>
  );
}

/** 周辺と奥行きを黒く落とすビネット。v4 準拠で暗部が 70% 以上を占めるよう深く締める。 */
export function Vignette({
  strength = 0.92,
  topDark = 0.65,
  bottomDark = 0.72,
}: {
  strength?: number;
  topDark?: number;
  bottomDark?: number;
}) {
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(ellipse 68% 62% at 50% 50%, transparent 28%, rgba(0, 0, 0, ${strength}) 100%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(0, 0, 0, ${topDark}) 0%, transparent 28%, transparent 72%, rgba(0, 0, 0, ${bottomDark}) 100%)`,
        }}
      />
    </AbsoluteFill>
  );
}

/** フィルム風の粒子。フレームごとに模様を変える。 */
export function Grain({ opacity = 0.055 }: { opacity?: number }) {
  const frame = useCurrentFrame();
  const seed = Math.floor(random(`grain-${frame}`) * 1000);
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity, mixBlendMode: "screen" }}>
      <svg width="100%" height="100%" aria-hidden="true">
        <filter id={`grain-${frame}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#grain-${frame})`} />
      </svg>
    </AbsoluteFill>
  );
}
