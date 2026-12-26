import type { GlassEffectContainerProps, HostProps } from "@expo/ui/swift-ui";
import type { GlassIconButtonProps, GlassLabelButtonProps } from "./GlassButton.types.ts";

export type GlassButtonGroupProps = Pick<GlassEffectContainerProps, "children" | "spacing"> &
  Pick<HostProps, "style">;

export type GlassGroupLabelButtonProps = Omit<GlassLabelButtonProps, "size" | "style">;

export type GlassGroupIconButtonProps = Omit<GlassIconButtonProps, "size" | "style">;
