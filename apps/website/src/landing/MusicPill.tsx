import { create, props } from "@stylexjs/stylex";
import { fontTokens } from "./tokens.stylex";
import { TrackArt } from "./TrackArt";
import type { ArtVariant } from "./TrackArt";
import { textLeading, textSize } from "#/design/typography.stylex";

const styles = create({
  pill: {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    gap: "0.75rem",
    alignItems: "center",
    fontFamily: fontTokens.body,
  },
  title: {
    display: "block",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
  },
  subtitle: {
    display: "block",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: "#5d6470",
  },
});

type MusicPillProps = {
  artVariant: ArtVariant;
  title: string;
  artist: string;
};

export function MusicPill({ artVariant, title, artist }: MusicPillProps) {
  return (
    <div {...props(styles.pill)}>
      <TrackArt.Decorative variant={artVariant} />
      <span>
        <strong {...props(styles.title)}>{title}</strong>
        <small {...props(styles.subtitle)}>{artist}</small>
      </span>
    </div>
  );
}
