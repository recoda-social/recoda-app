import type { ButtonProps, HostProps } from "@expo/ui/swift-ui";

export type GlassMenuOption<T extends string> = Required<Pick<ButtonProps, "label">> &
  Pick<ButtonProps, "systemImage" | "role"> & {
    value: T;
    description?: string;
  };

type GlassMenuBaseProps<T extends string> = Required<Pick<ButtonProps, "label">> &
  Pick<ButtonProps, "systemImage"> &
  Pick<HostProps, "style"> & {
    options: ReadonlyArray<GlassMenuOption<T>>;
    onSelect: (value: T) => void;
    /** メニューの先頭に出す見出し（例: 「公開範囲」）。 */
    title?: string;
  };

/** 選択中の値にチェックを付ける選択メニュー。 */
export type GlassSelectMenuProps<T extends string> = GlassMenuBaseProps<T> & {
  value: T;
};
