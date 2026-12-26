import { SymbolView } from "expo-symbols";
import { Pressable, Text } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { haptics } from "@/lib/haptics.ts";
import { iconGlyph } from "./icon-glyph.ts";
import type {
  GlassCloseButtonProps,
  GlassIconButtonProps,
  GlassLabelButtonProps,
} from "./GlassButton.types.ts";

function firePress(onPress: () => void) {
  haptics.selection();
  onPress();
}

export function GlassActionButton({
  label,
  systemImage,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
}: GlassLabelButtonProps) {
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={() => firePress(onPress)}
      style={[styles.base, styles.pill, styles.regular, disabled ? styles.disabled : null, style]}
    >
      {systemImage ? (
        <SymbolView name={systemImage} tintColor={theme.colors.text} size={17} />
      ) : null}
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export function GlassProminentButton({
  label,
  systemImage,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
}: GlassLabelButtonProps) {
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={() => firePress(onPress)}
      style={[styles.base, styles.pill, styles.prominent, disabled ? styles.disabled : null, style]}
    >
      {systemImage ? (
        <SymbolView name={systemImage} tintColor={theme.colors.primaryFg} size={17} />
      ) : null}
      <Text style={[styles.label, styles.labelProminent]}>{label}</Text>
    </Pressable>
  );
}

export function GlassDestructiveButton({
  label,
  systemImage,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
}: GlassLabelButtonProps) {
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={() => firePress(onPress)}
      style={[styles.base, styles.pill, styles.regular, disabled ? styles.disabled : null, style]}
    >
      {systemImage ? (
        <SymbolView name={systemImage} tintColor={theme.colors.danger} size={17} />
      ) : null}
      <Text style={[styles.label, styles.labelDestructive]}>{label}</Text>
    </Pressable>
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
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => firePress(onPress)}
      style={[styles.base, styles.circle, styles.regular, disabled ? styles.disabled : null, style]}
    >
      <SymbolView name={systemImage} tintColor={theme.colors.text} size={iconGlyph(size).size} />
    </Pressable>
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
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => firePress(onPress)}
      style={[
        styles.base,
        styles.circle,
        styles.prominent,
        disabled ? styles.disabled : null,
        style,
      ]}
    >
      <SymbolView
        name={systemImage}
        tintColor={theme.colors.primaryFg}
        size={iconGlyph(size).size}
      />
    </Pressable>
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
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => firePress(onPress)}
      style={[styles.base, styles.circle, styles.regular, disabled ? styles.disabled : null, style]}
    >
      <SymbolView name={systemImage} tintColor={theme.colors.danger} size={iconGlyph(size).size} />
    </Pressable>
  );
}

export function GlassCloseButton({
  onPress,
  accessibilityLabel = "閉じる",
  style,
}: GlassCloseButtonProps) {
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => firePress(onPress)}
      style={[styles.base, styles.circle, styles.regular, style]}
    >
      <SymbolView name="xmark" tintColor={theme.colors.text} size={iconGlyph().size} />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  // 形は pill と circle だけで、どちらも丸いため borderCurve は付けない。
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.gap.tight,
  },
  // 高さを circle の 38 に揃え、上下の余白は持たない。
  pill: {
    height: 38,
    paddingHorizontal: theme.space.px16,
    borderRadius: theme.corner.full,
  },
  circle: {
    width: 38,
    height: 38,
    borderRadius: theme.corner.full,
  },
  regular: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
  },
  prominent: {
    backgroundColor: theme.colors.primary,
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  labelProminent: {
    color: theme.colors.primaryFg,
  },
  labelDestructive: {
    color: theme.colors.danger,
  },
}));
