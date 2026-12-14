import type { CSSProperties, ReactNode } from "react";
import { color } from "../theme";

/** iPhone の画面の大きさ（ポイント）。中の UI はこの大きさで組み、zoom で拡大して文字をくっきり描く。 */
const SCREEN_WIDTH = 393;
const SCREEN_HEIGHT = 852;
const EDGE = 3.5;
const BEZEL = 10;

const sideButton = (style: CSSProperties): CSSProperties => ({
  position: "absolute",
  width: 4.5,
  backgroundImage: "linear-gradient(180deg, #74747c 0%, #3a3a40 30%, #1c1c20 70%, #58585f 100%)",
  borderRadius: 2,
  boxShadow: "0 0 2px rgba(0, 0, 0, 0.9)",
  ...style,
});

/**
 * 端末の筐体（チタンの縁・3D の厚み・黒いベゼル・Dynamic Island・側面のボタン・ガラスの反射）と画面。
 * depthX / depthY でカメラから見える側面の厚み方向を指定する。
 */
export function Phone({
  zoom,
  depthX = -6,
  depthY = 6,
  glareAngle = 148,
  children,
}: {
  zoom: number;
  depthX?: number;
  depthY?: number;
  glareAngle?: number;
  children: ReactNode;
}) {
  const outerWidth = SCREEN_WIDTH + (EDGE + BEZEL) * 2;
  const outerHeight = SCREEN_HEIGHT + (EDGE + BEZEL) * 2;
  return (
    <div style={{ zoom, position: "relative", width: outerWidth, height: outerHeight }}>
      {/* 筐体の 3D 厚み（チタン側面の立体感） */}
      {[1, 0.65, 0.35].map((ratio, idx) => (
        <div
          key={idx}
          style={{
            position: "absolute",
            inset: 0,
            transform: `translate(${depthX * ratio}px, ${depthY * ratio}px)`,
            borderRadius: 67,
            backgroundImage:
              "linear-gradient(145deg, #4b4b52 0%, #232327 32%, #101012 64%, #3d3d44 100%)",
            boxShadow: idx === 0 ? "0 30px 90px rgba(0, 0, 0, 0.95)" : undefined,
          }}
        />
      ))}

      {/* 側面ボタン（アクション・音量上下・電源） */}
      <div style={sideButton({ left: -3.5, top: 148, height: 30 })} />
      <div style={sideButton({ left: -3.5, top: 210, height: 58 })} />
      <div style={sideButton({ left: -3.5, top: 282, height: 58 })} />
      <div style={sideButton({ right: -3.5, top: 238, height: 92 })} />

      {/* チタンの表ベゼル（エッジの鋭いハイライト） */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: EDGE,
          backgroundImage:
            "linear-gradient(155deg, #b4b4bc 0%, #5a5a62 12%, #202024 38%, #141416 62%, #4a4a52 86%, #9e9ea6 100%)",
          borderRadius: 66,
          boxShadow: "inset 0 0.5px 1px rgba(255, 255, 255, 0.45)",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            padding: BEZEL,
            backgroundColor: "#040405",
            borderRadius: 62.5,
            boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.06)",
          }}
        >
          <div
            style={{
              position: "relative",
              width: SCREEN_WIDTH,
              height: SCREEN_HEIGHT,
              overflow: "hidden",
              backgroundColor: color.bg,
              borderRadius: 53,
              boxShadow: "0 0 24px rgba(180, 195, 215, 0.045)",
            }}
          >
            {children}

            {/* Dynamic Island */}
            <div
              style={{
                position: "absolute",
                top: 11,
                left: (SCREEN_WIDTH - 124) / 2,
                width: 124,
                height: 36,
                backgroundColor: "#000",
                borderRadius: 20,
                boxShadow: "inset 0 0 0 0.5px rgba(255, 255, 255, 0.08)",
              }}
            >
              {/* インカメラレンズの微かな反射 */}
              <div
                style={{
                  position: "absolute",
                  top: 12,
                  right: 16,
                  width: 11,
                  height: 11,
                  borderRadius: 9999,
                  backgroundImage:
                    "radial-gradient(circle at 35% 35%, #24304a 0%, #090c14 55%, #000 100%)",
                  boxShadow: "inset 0 0 1px rgba(130, 170, 255, 0.25)",
                }}
              />
            </div>

            {/* ホームインジケータ */}
            <div
              style={{
                position: "absolute",
                bottom: 8,
                left: (SCREEN_WIDTH - 138) / 2,
                width: 138,
                height: 5,
                backgroundColor: "rgba(255, 255, 255, 0.65)",
                borderRadius: 3,
              }}
            />

            {/* ガラス面の斜めの微かな映り込み */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                backgroundImage: `linear-gradient(${glareAngle}deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.015) 26%, transparent 48%, rgba(0, 0, 0, 0.16) 100%)`,
                borderRadius: 53,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
