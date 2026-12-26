import { Host } from "@expo/ui";
import { HStack, Image, Menu, Section, Text, Toggle } from "@expo/ui/swift-ui";
import {
  buttonBorderShape,
  buttonStyle,
  contentShape,
  controlSize,
  font,
  frame,
  glassEffect,
  lineLimit,
  menuOrder,
  padding,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import type { ReactElement, ReactNode } from "react";
import { gap, space } from "tokens";
import { haptics } from "@/lib/haptics.ts";
import { canUseLiquidGlass } from "./glass-support.ts";
import type { GlassMenuOption, GlassSelectMenuProps } from "./GlassMenu.types.ts";

/** 項目の中身。1 つ目の Text が名前、2 つ目が説明（サブタイトル）になり、アイコンは右端に出る。 */
function optionContent<T extends string>(option: GlassMenuOption<T>): Array<ReactElement> {
  const content = [<Text key="label">{option.label}</Text>];
  if (option.description) {
    content.push(<Text key="description">{option.description}</Text>);
  }
  if (option.systemImage) {
    content.push(<Image key="icon" systemName={option.systemImage} />);
  }
  return content;
}

/**
 * メニューを開くボタンの高さと文字の大きさ。隣に並べる GlassSegmentedControl（size="small"）の
 * 高さ 32pt と文字 13pt に合わせる。ボタンの形（buttonStyle("glass")）に任せると、
 * アイコンが文字より大きく描かれて 34〜37pt になり、並べたときに揃わない。
 */
const TRIGGER_HEIGHT = 32;
const TRIGGER_FONT_SIZE = 13;

type TriggerLabelProps = Pick<GlassSelectMenuProps<string>, "label" | "systemImage">;

/** メニューを開くボタンの中身（アイコン・名前・下向きの矢印）。 */
function TriggerLabelContent({ label, systemImage }: TriggerLabelProps) {
  return (
    <>
      {systemImage ? (
        <Image systemName={systemImage} modifiers={[font({ size: TRIGGER_FONT_SIZE })]} />
      ) : null}
      <Text modifiers={[font({ size: TRIGGER_FONT_SIZE, weight: "medium" }), lineLimit(1)]}>
        {label}
      </Text>
      <Image systemName="chevron.down" modifiers={[font({ size: 10, weight: "semibold" })]} />
    </>
  );
}

function GlassTriggerLabel({ label, systemImage }: TriggerLabelProps) {
  return (
    <HStack
      spacing={gap.tight.compact}
      modifiers={[
        padding({ horizontal: space.px12 }),
        frame({ height: TRIGGER_HEIGHT }),
        contentShape(shapes.capsule()),
        glassEffect({ glass: { variant: "regular", interactive: true }, shape: "capsule" }),
      ]}
    >
      <TriggerLabelContent label={label} systemImage={systemImage} />
    </HStack>
  );
}

function BorderedTriggerLabel({ label, systemImage }: TriggerLabelProps) {
  return (
    <HStack spacing={gap.tight.compact}>
      <TriggerLabelContent label={label} systemImage={systemImage} />
    </HStack>
  );
}

function GlassMenuFrame({
  label,
  systemImage,
  title,
  style,
  children,
}: Pick<GlassSelectMenuProps<string>, "label" | "systemImage" | "title" | "style"> & {
  children: ReactNode;
}) {
  const hasGlass = canUseLiquidGlass();

  return (
    <Host matchContents style={style}>
      <Menu
        label={
          hasGlass ? (
            <GlassTriggerLabel label={label} systemImage={systemImage} />
          ) : (
            <BorderedTriggerLabel label={label} systemImage={systemImage} />
          )
        }
        modifiers={
          hasGlass
            ? // ガラスと高さは TriggerLabel に持たせ、ボタンの形は足さない。
              [buttonStyle("plain"), menuOrder("fixed")]
            : [
                buttonStyle("bordered"),
                buttonBorderShape("capsule"),
                controlSize("small"),
                menuOrder("fixed"),
              ]
        }
      >
        {title ? <Section title={title}>{children}</Section> : children}
      </Menu>
    </Host>
  );
}

/** 選択中の値にシステムのチェックを付けるメニュー。 */
export function GlassSelectMenu<T extends string>({
  label,
  systemImage,
  value,
  options,
  onSelect,
  title,
  style,
}: GlassSelectMenuProps<T>) {
  return (
    <GlassMenuFrame label={label} systemImage={systemImage} title={title} style={style}>
      {options.map((option) => {
        const handleSelect = () => {
          haptics.selection();
          onSelect(option.value);
        };
        return option.description ? (
          <Toggle key={option.value} isOn={option.value === value} onIsOnChange={handleSelect}>
            {optionContent(option)}
          </Toggle>
        ) : (
          <Toggle
            key={option.value}
            isOn={option.value === value}
            label={option.label}
            systemImage={option.systemImage}
            onIsOnChange={handleSelect}
          />
        );
      })}
    </GlassMenuFrame>
  );
}
