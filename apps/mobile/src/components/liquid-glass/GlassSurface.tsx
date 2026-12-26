import { defineVariants } from "compound";
import { GlassContainer, GlassView } from "expo-glass-effect";
import type { GlassContainerProps, GlassViewProps } from "expo-glass-effect";
import { StyleSheet } from "react-native-unistyles";
import { canUseLiquidGlass, useReduceTransparency } from "./glass-support.ts";

type GlassSurfaceVariantProps = Pick<
  GlassViewProps,
  "children" | "style" | "tintColor" | "colorScheme" | "ref"
>;

function GlassBox({
  style,
  interactive,
  glassEffectStyle,
  ...props
}: GlassSurfaceVariantProps & {
  interactive: boolean;
  glassEffectStyle: "regular" | "clear";
}) {
  const reduceTransparency = useReduceTransparency();
  const useGlass = !reduceTransparency && canUseLiquidGlass();

  // expo-glass-effect の GlassView は iOS 以外では自動で通常の View として描画される。
  // iOS 26 未満や「透明度を下げる」が有効なときも、glassEffectStyle="none" + solidFallback で統一する。
  return (
    <GlassView
      {...props}
      glassEffectStyle={useGlass ? glassEffectStyle : "none"}
      isInteractive={useGlass && interactive}
      style={[useGlass ? styles.glassBase : styles.solidFallback, style]}
    />
  );
}

/** 静的なガラスの面（カード、ポップオーバー、バナーなど）。 */
function Regular(props: GlassSurfaceVariantProps) {
  return <GlassBox {...props} interactive={false} glassEffectStyle="regular" />;
}

/** 押したり触ったりして操作するガラスの面（入力欄、日付のマスなど）。 */
function Interactive(props: GlassSurfaceVariantProps) {
  return <GlassBox {...props} interactive glassEffectStyle="regular" />;
}

/** 背後の絵をそのまま透かす、操作できるガラスの面（3D の上に浮かせるボタンなど）。 */
function ClearInteractive(props: GlassSurfaceVariantProps) {
  return <GlassBox {...props} interactive glassEffectStyle="clear" />;
}

export const GlassSurface = defineVariants({ Regular, Interactive, ClearInteractive });

/**
 * 並べたガラスの面（GlassSurface）を 1 つの層で描く。面どうしが互いの光を映し合い、
 * 1 枚ずつ描くより軽い。expo-glass-effect の GlassContainer は iOS 以外では自動で通常の View になる。
 */
export function GlassSurfaceGroup({ spacing = 0, ...props }: GlassContainerProps) {
  return <GlassContainer spacing={spacing} {...props} />;
}

const styles = StyleSheet.create((theme) => ({
  glassBase: {
    borderCurve: "continuous",
  },
  solidFallback: {
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
}));
