import { Host } from "@expo/ui";
import { Button, Image, Label } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  buttonBorderShape,
  buttonStyle,
  controlSize,
  disabled as disabledModifier,
  frame,
} from "@expo/ui/swift-ui/modifiers";
import { haptics } from "@/lib/haptics.ts";
import { canUseLiquidGlass } from "./glass-support.ts";
import { iconGlyph } from "./icon-glyph.ts";
import type {
  GlassCloseButtonProps,
  GlassIconButtonProps,
  GlassLabelButtonProps,
} from "./GlassButton.types.ts";

function regularButtonStyle() {
  return canUseLiquidGlass() ? "glass" : "bordered";
}

function prominentButtonStyle() {
  return canUseLiquidGlass() ? "glassProminent" : "borderedProminent";
}

/**
 * アイコンつきラベルの最小の高さ。SF Symbol は記号ごとに高さが違い（sparkles は plus より高い）、
 * 並べたボタンの高さがずれる。小さいボタンでは、どの記号でも同じ高さになるよう揃える。
 */
function labelModifiers(size: GlassLabelButtonProps["size"]) {
  return size === "small" ? [frame({ minHeight: 22 })] : [];
}

function GlyphImage({ systemImage, size }: Pick<GlassIconButtonProps, "systemImage" | "size">) {
  const glyph = iconGlyph(size);
  return (
    <Image
      systemName={systemImage}
      size={glyph.size}
      modifiers={[frame({ width: glyph.box, height: glyph.box })]}
    />
  );
}

function firePress(onPress: () => void) {
  haptics.selection();
  onPress();
}

export function GlassActionButton({
  label,
  systemImage,
  onPress,
  size = "regular",
  disabled = false,
  accessibilityLabel,
  style,
}: GlassLabelButtonProps) {
  const modifiers = [
    buttonStyle(regularButtonStyle()),
    buttonBorderShape("capsule"),
    controlSize(size),
    disabledModifier(disabled),
    ...(accessibilityLabel ? [accessibilityLabelModifier(accessibilityLabel)] : []),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      {systemImage ? (
        <Button onPress={() => firePress(onPress)} modifiers={modifiers}>
          <Label title={label} systemImage={systemImage} modifiers={labelModifiers(size)} />
        </Button>
      ) : (
        <Button label={label} onPress={() => firePress(onPress)} modifiers={modifiers} />
      )}
    </Host>
  );
}

export function GlassProminentButton({
  label,
  systemImage,
  onPress,
  size = "regular",
  disabled = false,
  accessibilityLabel,
  style,
}: GlassLabelButtonProps) {
  const modifiers = [
    buttonStyle(prominentButtonStyle()),
    buttonBorderShape("capsule"),
    controlSize(size),
    disabledModifier(disabled),
    ...(accessibilityLabel ? [accessibilityLabelModifier(accessibilityLabel)] : []),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      {systemImage ? (
        <Button onPress={() => firePress(onPress)} modifiers={modifiers}>
          <Label title={label} systemImage={systemImage} modifiers={labelModifiers(size)} />
        </Button>
      ) : (
        <Button label={label} onPress={() => firePress(onPress)} modifiers={modifiers} />
      )}
    </Host>
  );
}

export function GlassDestructiveButton({
  label,
  systemImage,
  onPress,
  size = "regular",
  disabled = false,
  accessibilityLabel,
  style,
}: GlassLabelButtonProps) {
  const modifiers = [
    buttonStyle(regularButtonStyle()),
    buttonBorderShape("capsule"),
    controlSize(size),
    disabledModifier(disabled),
    ...(accessibilityLabel ? [accessibilityLabelModifier(accessibilityLabel)] : []),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      {systemImage ? (
        <Button role="destructive" onPress={() => firePress(onPress)} modifiers={modifiers}>
          <Label title={label} systemImage={systemImage} modifiers={labelModifiers(size)} />
        </Button>
      ) : (
        <Button
          role="destructive"
          label={label}
          onPress={() => firePress(onPress)}
          modifiers={modifiers}
        />
      )}
    </Host>
  );
}

export function GlassIconButton({
  systemImage,
  onPress,
  size = "regular",
  disabled = false,
  accessibilityLabel,
  style,
}: GlassIconButtonProps) {
  const modifiers = [
    buttonStyle(regularButtonStyle()),
    buttonBorderShape("circle"),
    controlSize(size),
    disabledModifier(disabled),
    accessibilityLabelModifier(accessibilityLabel),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      <Button onPress={() => firePress(onPress)} modifiers={modifiers}>
        <GlyphImage systemImage={systemImage} size={size} />
      </Button>
    </Host>
  );
}

export function GlassProminentIconButton({
  systemImage,
  onPress,
  size = "regular",
  disabled = false,
  accessibilityLabel,
  style,
}: GlassIconButtonProps) {
  const modifiers = [
    buttonStyle(prominentButtonStyle()),
    buttonBorderShape("circle"),
    controlSize(size),
    disabledModifier(disabled),
    accessibilityLabelModifier(accessibilityLabel),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      <Button onPress={() => firePress(onPress)} modifiers={modifiers}>
        <GlyphImage systemImage={systemImage} size={size} />
      </Button>
    </Host>
  );
}

export function GlassDestructiveIconButton({
  systemImage,
  onPress,
  size = "regular",
  disabled = false,
  accessibilityLabel,
  style,
}: GlassIconButtonProps) {
  const modifiers = [
    buttonStyle(regularButtonStyle()),
    buttonBorderShape("circle"),
    controlSize(size),
    disabledModifier(disabled),
    accessibilityLabelModifier(accessibilityLabel),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      <Button role="destructive" onPress={() => firePress(onPress)} modifiers={modifiers}>
        <GlyphImage systemImage={systemImage} size={size} />
      </Button>
    </Host>
  );
}

export function GlassCloseButton({
  onPress,
  accessibilityLabel = "閉じる",
  style,
}: GlassCloseButtonProps) {
  const modifiers = [
    buttonStyle(regularButtonStyle()),
    buttonBorderShape("circle"),
    accessibilityLabelModifier(accessibilityLabel),
  ];

  return (
    <Host matchContents ignoreSafeArea="all" style={style}>
      <Button role="close" onPress={() => firePress(onPress)} modifiers={modifiers}>
        <GlyphImage systemImage="xmark" />
      </Button>
    </Host>
  );
}
