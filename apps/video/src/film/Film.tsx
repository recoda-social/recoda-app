import { useId } from "react";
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
 * 光学的な色収差ぼかし（Chromatic Aberration / Chromatic Blur）の SVG フィルタ。
 * R・G・B チャンネルをわずかに異なる量だけずらしてぼかし、再合成することで、
 * ピントの外れた白い縁やキーボードの輪郭に、実機マクロレンズのような虹色（シアン／マゼンタ）のにじみを生む。
 */
function ChromaticBlurFilter({
  id,
  blur,
  shiftX,
  shiftY,
}: {
  id: string;
  blur: number;
  shiftX: number;
  shiftY: number;
}) {
  const rBlur = Number((blur * 0.94).toFixed(2));
  const gBlur = Number((blur * 0.84).toFixed(2));
  const bBlur = Number((blur * 1.08).toFixed(2));
  return (
    <svg
      width="0"
      height="0"
      style={{ position: "absolute", pointerEvents: "none" }}
      aria-hidden="true"
    >
      <defs>
        <filter
          id={id}
          x="-10%"
          y="-10%"
          width="120%"
          height="120%"
          colorInterpolationFilters="sRGB"
        >
          {/* Red channel */}
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="r-only"
          />
          <feGaussianBlur in="r-only" stdDeviation={rBlur} result="r-blur" />
          <feOffset in="r-blur" dx={-shiftX} dy={-shiftY} result="r-out" />

          {/* Green channel */}
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="g-only"
          />
          <feGaussianBlur in="g-only" stdDeviation={gBlur} result="g-out" />

          {/* Blue channel */}
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="b-only"
          />
          <feGaussianBlur in="b-only" stdDeviation={bBlur} result="b-blur" />
          <feOffset in="b-blur" dx={shiftX} dy={shiftY} result="b-out" />

          {/* Exact additive RGB recombination */}
          <feBlend in="r-out" in2="g-out" mode="screen" result="rg" />
          <feBlend in="rg" in2="b-out" mode="screen" />
        </filter>
      </defs>
    </svg>
  );
}

/**
 * 3 段階の光学的な被写界深度（シャープ → 中ボケ → 深ボケ）＋色収差ぼかし（Chromatic Blur）。
 * angle で端末の傾きにピント面を揃え、ピント外の縁に v4 のようなシアン／赤紫の色のにじみを出す。
 */
export function DepthOfField({
  focus,
  band,
  blur = 10,
  angle = 0,
  chroma = 5.5,
  render,
}: {
  focus: number;
  band: number;
  blur?: number;
  angle?: number;
  /** 深ボケ層での RGB チャンネル分離量（px）。0 で通常ぼかし。 */
  chroma?: number;
  render: () => ReactNode;
}) {
  const uid = useId().replaceAll(":", "");
  const farId = `dof-far-${uid}`;
  const midId = `dof-mid-${uid}`;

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
  const midBlur = Math.round(blur * 0.36 * 10) / 10;
  const midStyle: CSSProperties = {
    filter: chroma > 0 ? `url(#${midId})` : `blur(${midBlur}px)`,
    maskImage: midMask,
    WebkitMaskImage: midMask,
  };
  const farStyle: CSSProperties = {
    filter: chroma > 0 ? `url(#${farId})` : `blur(${blur}px)`,
  };

  return (
    <AbsoluteFill>
      {chroma > 0 ? (
        <>
          <ChromaticBlurFilter id={farId} blur={blur} shiftX={chroma} shiftY={chroma * 0.65} />
          <ChromaticBlurFilter
            id={midId}
            blur={midBlur}
            shiftX={chroma * 0.38}
            shiftY={chroma * 0.25}
          />
        </>
      ) : null}
      {/* 遠景・近景の深い色収差ボケ */}
      <AbsoluteFill style={farStyle}>{render()}</AbsoluteFill>
      {/* 中間ボケ（ピント面から滑らかに色収差を立ち上げる） */}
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
