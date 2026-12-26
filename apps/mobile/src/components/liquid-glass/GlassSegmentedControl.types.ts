import type { HostProps } from "@expo/ui/swift-ui";
import type { GlassControlSize } from "./GlassButton.types.ts";

type SegmentedOption<T extends string> = {
  value: T;
  label: string;
};

export type GlassSegmentedControlProps<T extends string> = Pick<HostProps, "style"> & {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  /** 隣に置くボタンやメニューと同じ大きさにすると、高さが揃う。 */
  size?: GlassControlSize;
};
