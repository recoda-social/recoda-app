import { useState } from "react";
import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { motion } from "#/motion.stylex";
import { fontTokens, landingMedia, landingTokens as t } from "./tokens.stylex";
import { Logo } from "./Logo";
import { StartButton } from "./StartButton";
import { textLeading, textSize } from "#/design/typography.stylex";

const styles = create({
  header: {
    position: "relative",
    width: "100%",
    backgroundColor: t.paper,
  },
  headerInner: {
    position: "relative",
    zIndex: 2,
    display: "grid",
    gridTemplateColumns: {
      default: "1fr auto 1fr auto",
      "@media (max-width: 980px)": "1fr auto auto",
    },
    gap: {
      default: "2rem",
      "@media (max-width: 640px)": "0.75rem",
    },
    alignItems: "center",
    width: "min(100%, 78rem)",
    minHeight: {
      default: "5rem",
      "@media (max-width: 640px)": "4.5rem",
    },
    paddingInline: {
      default: "clamp(1.25rem, 3vw, 2.5rem)",
      "@media (max-width: 640px)": "1rem",
    },
    paddingTop: "calc(1rem + env(safe-area-inset-top, 0px))",
    paddingBottom: "1rem",
    marginBlock: "0",
    marginInline: "auto",
  },
  nav: {
    display: {
      default: "flex",
      "@media (max-width: 980px)": "none",
    },
    gap: "clamp(1.5rem, 4vw, 4rem)",
    alignItems: "center",
    fontFamily: fontTokens.body,
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    color: "#11151f",
  },
  navLink: {
    color: {
      default: "inherit",
      ":hover": {
        default: "inherit",
        [landingMedia.hover]: "#6f64e8",
      },
    },
    textDecoration: "none",
    opacity: {
      default: 1,
      ":active": 0.65,
    },
    transition: "color 120ms ease, opacity 120ms ease",
  },
  headerPrimaryLinkHidden: {
    // StartButton の display（inline-flex）を、640px 以下でだけ none にする。default を null にすると inline-flex も消える。
    display: {
      default: "inline-flex",
      "@media (max-width: 640px)": "none",
    },
  },
  menuButton: {
    position: "relative",
    display: {
      default: "none",
      "@media (max-width: 980px)": "inline-block",
    },
    width: "2.75rem",
    height: "2.75rem",
    padding: 0,
    overflow: "visible",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderColor: "transparent",
    borderStyle: "none",
    borderWidth: 0,
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [landingMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 140ms ${motion.easeOut}`,
      [landingMedia.reducedMotion]: "none",
    },
  },
  menuButtonBarTop: {
    position: "absolute",
    top: "50%",
    left: "50%",
    display: "block",
    width: "1.5rem",
    height: "0.125rem",
    backgroundColor: t.ink,
    borderRadius: "999px",
    transform: "translate(-50%, -50%) translateY(-0.4rem)",
    transition: {
      default: `transform 200ms ${motion.easeOut}`,
      "@media (prefers-reduced-motion: reduce)": "none",
    },
  },
  menuButtonBarBottom: {
    position: "absolute",
    top: "50%",
    left: "50%",
    display: "block",
    width: "1.5rem",
    height: "0.125rem",
    backgroundColor: t.ink,
    borderRadius: "999px",
    transform: "translate(-50%, -50%) translateY(0.4rem)",
    transition: {
      default: `transform 200ms ${motion.easeOut}`,
      "@media (prefers-reduced-motion: reduce)": "none",
    },
  },
  menuButtonBarTopOpen: {
    transform: "translate(-50%, -50%) rotate(45deg)",
  },
  menuButtonBarBottomOpen: {
    transform: "translate(-50%, -50%) rotate(-45deg)",
  },
  mobileNav: {
    position: "absolute",
    top: "100%",
    right: 0,
    left: 0,
    zIndex: 1,
    display: {
      default: "none",
      "@media (max-width: 980px)": "flex",
    },
    visibility: "hidden",
    flexDirection: "column",
    gap: "1.25rem",
    width: "100%",
    paddingBlock: "1.5rem",
    paddingInline: {
      default: "clamp(1.25rem, 3vw, 2.5rem)",
      "@media (max-width: 640px)": "1rem",
    },
    fontFamily: fontTokens.body,
    fontSize: textSize.headline,
    fontWeight: 600,
    lineHeight: textLeading.headline,
    color: "#11151f",
    pointerEvents: "none",
    backgroundColor: t.paper,
    boxShadow: "0 1rem 2rem rgba(17, 21, 29, 0.16)",
    opacity: 0,
    transform: {
      default: "translateY(-6px) scale(0.98)",
      "@media (prefers-reduced-motion: reduce)": "none",
    },
    transformOrigin: "top",
    transition: {
      default: `opacity 200ms ${motion.easeOut}, transform 200ms ${motion.easeOut}, visibility 0s linear 200ms`,
      "@media (prefers-reduced-motion: reduce)": "opacity 150ms ease, visibility 0s linear 150ms",
    },
  },
  mobileNavOpen: {
    visibility: "visible",
    pointerEvents: "auto",
    opacity: 1,
    transform: "translateY(0) scale(1)",
    transition: {
      default: `opacity 200ms ${motion.easeOut}, transform 200ms ${motion.easeOut}, visibility 0s linear 0s`,
      "@media (prefers-reduced-motion: reduce)": "opacity 150ms ease, visibility 0s linear 0s",
    },
  },
  navLinkMobile: {
    color: {
      default: "inherit",
      ":hover": {
        default: "inherit",
        [landingMedia.hover]: "#6f64e8",
      },
    },
    textDecoration: "none",
    opacity: {
      default: 1,
      ":active": 0.65,
    },
    transition: "color 120ms ease, opacity 120ms ease",
  },
});

export function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <Collapsible
      open={isMenuOpen}
      onOpenChange={setIsMenuOpen}
      render={<header />}
      {...props(styles.header)}
    >
      <div {...props(styles.headerInner)}>
        <Logo />
        <nav aria-label="メインナビゲーション" {...props(styles.nav)}>
          <a href="#about" {...props(styles.navLink)}>
            About
          </a>
          <a href="#how-it-works" {...props(styles.navLink)}>
            How it works
          </a>
          <a href="#voices" {...props(styles.navLink)}>
            Voices
          </a>
          <Link to="/discover" {...props(styles.navLink)}>
            Blind CD
          </Link>
        </nav>
        <StartButton style={styles.headerPrimaryLinkHidden} />
        <CollapsibleTrigger
          aria-label={isMenuOpen ? "メニューを閉じる" : "メニューを開く"}
          {...props(styles.menuButton)}
        >
          <span {...props(styles.menuButtonBarTop, isMenuOpen && styles.menuButtonBarTopOpen)} />
          <span
            {...props(styles.menuButtonBarBottom, isMenuOpen && styles.menuButtonBarBottomOpen)}
          />
        </CollapsibleTrigger>
      </div>
      <CollapsiblePanel
        render={<nav aria-label="モバイルナビゲーション" />}
        {...props(styles.mobileNav, isMenuOpen && styles.mobileNavOpen)}
      >
        <a href="#about" {...props(styles.navLinkMobile)} onClick={() => setIsMenuOpen(false)}>
          About
        </a>
        <a
          href="#how-it-works"
          {...props(styles.navLinkMobile)}
          onClick={() => setIsMenuOpen(false)}
        >
          How it works
        </a>
        <a href="#voices" {...props(styles.navLinkMobile)} onClick={() => setIsMenuOpen(false)}>
          Voices
        </a>
        <Link to="/discover" {...props(styles.navLinkMobile)} onClick={() => setIsMenuOpen(false)}>
          Blind CD
        </Link>
      </CollapsiblePanel>
    </Collapsible>
  );
}
