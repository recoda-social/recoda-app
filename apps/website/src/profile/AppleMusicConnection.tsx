import { create, props } from "@stylexjs/stylex";
import { Button } from "@ui-sdk/react/button";
import { MusicNoteIcon } from "#/chat/icons";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { usePreviewPlayer } from "#/songs/preview-player";
import { textLeading, textSize } from "#/design/typography.stylex";

export function AppleMusicConnection() {
  const { state, actions } = usePreviewPlayer();
  const { isAppleMusicAuthorized, isAuthorizingAppleMusic } = state;

  return (
    <section aria-label="Apple Music 連携" {...props(styles.card)}>
      <div {...props(styles.info)}>
        <div {...props(styles.iconWrap)} aria-hidden="true">
          <MusicNoteIcon />
        </div>
        <div {...props(styles.copy)}>
          <div {...props(styles.headingRow)}>
            <h2 {...props(styles.heading)}>Apple Music</h2>
            {isAppleMusicAuthorized ? <span {...props(styles.statusBadge)}>連携中</span> : null}
          </div>
          <p {...props(styles.desc)}>
            {isAppleMusicAuthorized
              ? "試聴バーの「フルで聴く」から曲をフル再生できます。"
              : "有料アカウントを連携すると、試聴した曲をそのままフル再生できます。"}
          </p>
        </div>
      </div>

      {isAppleMusicAuthorized ? (
        <Button
          type="button"
          onClick={() => void actions.unauthorizeAppleMusic()}
          {...props(styles.secondaryBtn)}
        >
          連携を解除
        </Button>
      ) : (
        <Button
          type="button"
          disabled={isAuthorizingAppleMusic}
          onClick={() => void actions.authorizeAppleMusic()}
          {...props(styles.primaryBtn)}
        >
          {isAuthorizingAppleMusic ? "連携中…" : "連携する"}
        </Button>
      )}
    </section>
  );
}

const styles = create({
  card: {
    display: "flex",
    flexWrap: "wrap",
    gap: gap.stack,
    alignItems: "center",
    justifyContent: "space-between",
    padding: inset.card,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  info: {
    display: "flex",
    flexGrow: 1,
    flexShrink: 1,
    gap: gap.inline,
    alignItems: "center",
    minWidth: 0,
  },
  iconWrap: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: 36,
    height: 36,
    color: t.text,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  copy: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  headingRow: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
  },
  heading: {
    margin: 0,
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    color: t.text,
  },
  statusBadge: {
    paddingBlock: space.px2,
    paddingInline: space.px8,
    fontSize: textSize.caption2,
    fontWeight: 600,
    lineHeight: textLeading.caption2,
    color: t.primaryFg,
    backgroundColor: t.primary,
    borderRadius: corner.full,
  },
  desc: {
    margin: 0,
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  primaryBtn: {
    flexShrink: 0,
    height: 34,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: t.primaryFg,
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    backgroundColor: t.primary,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.control,
    cornerShape: "squircle",
    opacity: {
      default: 1,
      ":disabled": 0.5,
    },
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
  secondaryBtn: {
    flexShrink: 0,
    height: 34,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    cursor: "pointer",
    backgroundColor: {
      default: t.surfaceElevated,
      ":hover": {
        default: t.surfaceElevated,
        [chatMedia.hover]: t.hover,
      },
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
});
