import { create, props } from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { textLeading, textSize } from "#/design/typography.stylex";

const styles = create({
  base: {
    display: "inline-grid",
    flexGrow: "0",
    flexShrink: "0",
    flexBasis: "auto",
    placeItems: "center",
    width: "1.75rem",
    height: "1.75rem",
    fontSize: textSize.caption1,
    fontWeight: 780,
    lineHeight: textLeading.caption1,
    color: "#fff",
    backgroundImage: "linear-gradient(135deg, #1f2632, #8184ad)",
    borderRadius: "50%",
  },
});

type AvatarProps = {
  children: string;
  style?: StyleXStyles<{ width?: string; height?: string; fontSize?: string; lineHeight?: string }>;
};

export function Avatar({ children, style }: AvatarProps) {
  return <span {...props(styles.base, style)}>{children}</span>;
}
