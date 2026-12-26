import type { ButtonProps, HostProps } from "@expo/ui/swift-ui";
import type { controlSize } from "@expo/ui/swift-ui/modifiers";

export type GlassControlSize = Extract<
  Parameters<typeof controlSize>[0],
  "small" | "regular" | "large"
>;

export type GlassLabelButtonProps = Required<Pick<ButtonProps, "label" | "onPress">> &
  Pick<ButtonProps, "systemImage"> &
  Pick<HostProps, "style"> & {
    size?: GlassControlSize;
    disabled?: boolean;
    accessibilityLabel?: string;
  };

export type GlassIconButtonProps = Required<Pick<ButtonProps, "systemImage" | "onPress">> &
  Pick<HostProps, "style"> & {
    size?: GlassControlSize;
    disabled?: boolean;
    accessibilityLabel: string;
  };

export type GlassCloseButtonProps = Required<Pick<ButtonProps, "onPress">> &
  Pick<HostProps, "style"> & {
    accessibilityLabel?: string;
  };
