import { Host } from "@expo/ui";
import { Picker, Text } from "@expo/ui/swift-ui";
import { controlSize, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { haptics } from "@/lib/haptics.ts";
import type { GlassSegmentedControlProps } from "./GlassSegmentedControl.types.ts";

export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "regular",
  style,
}: GlassSegmentedControlProps<T>) {
  return (
    <Host matchContents style={[{ width: "100%" }, style]}>
      <Picker
        selection={value}
        onSelectionChange={(next) => {
          if (next !== value) {
            haptics.selection();
            onChange(next);
          }
        }}
        modifiers={[pickerStyle("segmented"), controlSize(size)]}
      >
        {options.map((option) => (
          <Text key={option.value} modifiers={[tag(option.value)]}>
            {option.label}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}
