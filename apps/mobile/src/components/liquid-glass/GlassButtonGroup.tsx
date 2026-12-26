import { View } from "react-native";
import { gap } from "tokens";
import { GlassActionButton, GlassIconButton, GlassProminentButton } from "./GlassButton.tsx";
import type {
  GlassButtonGroupProps,
  GlassGroupIconButtonProps,
  GlassGroupLabelButtonProps,
} from "./GlassButtonGroup.types.ts";

export function GlassButtonGroup({
  children,
  spacing = gap.inline.compact,
  style,
}: GlassButtonGroupProps) {
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: spacing }, style]}>
      {children}
    </View>
  );
}

export function GlassGroupProminentButton(props: GlassGroupLabelButtonProps) {
  return <GlassProminentButton {...props} />;
}

export function GlassGroupCancelButton(props: GlassGroupLabelButtonProps) {
  return <GlassActionButton {...props} />;
}

export function GlassGroupIconButton(props: GlassGroupIconButtonProps) {
  return <GlassIconButton {...props} />;
}
