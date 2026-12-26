import { SymbolView } from "expo-symbols";
import { Pressable, Text } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { haptics } from "@/lib/haptics.ts";
import type { GlassSelectMenuProps } from "./GlassMenu.types.ts";

export function GlassSelectMenu<T extends string>({
  label,
  systemImage,
  value,
  options,
  onSelect,
  style,
}: GlassSelectMenuProps<T>) {
  const { theme } = useUnistyles();

  const cycleNext = () => {
    const idx = options.findIndex((opt) => opt.value === value);
    const next = options[(idx + 1) % options.length];
    if (next) {
      haptics.selection();
      onSelect(next.value);
    }
  };

  return (
    <Pressable onPress={cycleNext} style={[styles.pill, style]}>
      {systemImage ? (
        <SymbolView name={systemImage} tintColor={theme.colors.text} size={14} />
      ) : null}
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  // iOS の GlassMenu と同じ高さ 32 にし、上下の余白は持たない。
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.tight,
    height: 32,
    paddingHorizontal: theme.space.px12,
    borderRadius: theme.corner.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
  },
  label: {
    color: theme.colors.text,
    ...theme.typography.text.caption2,
    fontWeight: "600",
  },
}));
