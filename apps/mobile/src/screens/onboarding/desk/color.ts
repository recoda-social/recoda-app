import { Color, LinearSRGBColorSpace } from "three/webgpu";

/** r128 の Color(hex) は色空間を変換せず、そのままの値をシェーダーに渡す。それと同じ値の色を作る。 */
export function rawColor(hex: number): Color {
  return new Color().setRGB(
    ((hex >> 16) & 0xff) / 255,
    ((hex >> 8) & 0xff) / 255,
    (hex & 0xff) / 255,
    LinearSRGBColorSpace,
  );
}
