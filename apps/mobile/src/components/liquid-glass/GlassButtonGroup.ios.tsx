import { Host } from "@expo/ui";
import { Button, GlassEffectContainer, HStack, Image, Label } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  buttonBorderShape,
  buttonStyle,
  disabled as disabledModifier,
  frame,
} from "@expo/ui/swift-ui/modifiers";
import { gap } from "tokens";
import { haptics } from "@/lib/haptics.ts";
import { canUseLiquidGlass } from "./glass-support.ts";
import { iconGlyph } from "./icon-glyph.ts";
import type {
  GlassButtonGroupProps,
  GlassGroupIconButtonProps,
  GlassGroupLabelButtonProps,
} from "./GlassButtonGroup.types.ts";

function regularStyle() {
  return canUseLiquidGlass() ? "glass" : "bordered";
}

function prominentStyle() {
  return canUseLiquidGlass() ? "glassProminent" : "borderedProminent";
}

function firePress(onPress: () => void) {
  haptics.selection();
  onPress();
}

export function GlassButtonGroup({
  children,
  spacing = gap.inline.compact,
  style,
}: GlassButtonGroupProps) {
  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      <GlassEffectContainer spacing={spacing}>
        <HStack spacing={spacing}>{children}</HStack>
      </GlassEffectContainer>
    </Host>
  );
}

export function GlassGroupProminentButton({
  label,
  systemImage,
  onPress,
  disabled = false,
  accessibilityLabel,
}: GlassGroupLabelButtonProps) {
  const modifiers = [
    buttonStyle(prominentStyle()),
    buttonBorderShape("capsule"),
    disabledModifier(disabled),
    ...(accessibilityLabel ? [accessibilityLabelModifier(accessibilityLabel)] : []),
  ];

  if (systemImage) {
    return (
      <Button onPress={() => firePress(onPress)} modifiers={modifiers}>
        <Label title={label} systemImage={systemImage} />
      </Button>
    );
  }
  return <Button label={label} onPress={() => firePress(onPress)} modifiers={modifiers} />;
}

export function GlassGroupCancelButton({
  label,
  systemImage,
  onPress,
  disabled = false,
  accessibilityLabel,
}: GlassGroupLabelButtonProps) {
  const modifiers = [
    buttonStyle(regularStyle()),
    buttonBorderShape("capsule"),
    disabledModifier(disabled),
    ...(accessibilityLabel ? [accessibilityLabelModifier(accessibilityLabel)] : []),
  ];

  if (systemImage) {
    return (
      <Button role="cancel" onPress={() => firePress(onPress)} modifiers={modifiers}>
        <Label title={label} systemImage={systemImage} />
      </Button>
    );
  }
  return (
    <Button role="cancel" label={label} onPress={() => firePress(onPress)} modifiers={modifiers} />
  );
}

export function GlassGroupIconButton({
  systemImage,
  onPress,
  disabled = false,
  accessibilityLabel,
}: GlassGroupIconButtonProps) {
  const modifiers = [
    buttonStyle(regularStyle()),
    buttonBorderShape("circle"),
    disabledModifier(disabled),
    accessibilityLabelModifier(accessibilityLabel),
  ];

  return (
    <Button onPress={() => firePress(onPress)} modifiers={modifiers}>
      <Image
        systemName={systemImage}
        size={iconGlyph().size}
        modifiers={[frame({ width: iconGlyph().box, height: iconGlyph().box })]}
      />
    </Button>
  );
}
