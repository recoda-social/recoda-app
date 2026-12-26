import type { ReactNode } from "react";
import { useVideoConfig } from "remotion";
import { COLORS, FONT_STACK } from "../../data/script";

interface ChatColumnProps {
  children: ReactNode;
  verticalAlign?: "center" | "flex-end";
  paddingBottom?: number;
}

export function ChatColumn({
  children,
  verticalAlign = "center",
  paddingBottom = 0,
}: ChatColumnProps) {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const columnWidth = isVertical ? Math.round(width * 0.88) : 720;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        backgroundColor: COLORS.white,
        display: "flex",
        justifyContent: "center",
        alignItems: verticalAlign,
        paddingBottom,
        fontFamily: FONT_STACK,
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          width: columnWidth,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </div>
    </div>
  );
}
