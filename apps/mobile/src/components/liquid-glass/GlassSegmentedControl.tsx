import { Pressable, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { haptics } from "@/lib/haptics.ts";
import type { GlassSegmentedControlProps } from "./GlassSegmentedControl.types.ts";

export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: GlassSegmentedControlProps<T>) {
  return (
    <View style={[styles.segmented, style]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!active) {
                haptics.selection();
                onChange(option.value);
              }
            }}
            style={[styles.segmentItem, active ? styles.segmentActive : null]}
          >
            <Text style={[styles.segmentLabel, active ? styles.segmentLabelActive : null]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // 項目（corner.controlSmall）を inset.tight で囲むため、外側は corner.control（8 + 4）にする。
  segmented: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.corner.control,
    borderCurve: "continuous",
    padding: theme.inset.tight,
    gap: theme.gap.tight,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: theme.space.px8,
    borderRadius: theme.corner.controlSmall,
    borderCurve: "continuous",
    alignItems: "center",
  },
  segmentActive: {
    backgroundColor: theme.colors.surfaceElevated,
  },
  segmentLabel: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
    fontWeight: "600",
  },
  segmentLabelActive: {
    color: theme.colors.text,
  },
}));
