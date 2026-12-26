import type { CSSProperties } from "react";
import { textStyle } from "tokens";

/**
 * StyleX を使わない inline の style で、HIG の text style を使うための値。
 * lineHeight は単位の無い数値だと倍率になるため、px を付けて返す。
 */
export function inlineTextStyle(name: keyof typeof textStyle): CSSProperties {
  const style = textStyle[name];
  return { fontSize: style.fontSize, lineHeight: `${style.lineHeight}px` };
}
