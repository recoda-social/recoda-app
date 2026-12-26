import { StyleSheet } from "react-native-unistyles";
import {
  corner,
  darkColors,
  favoriteAccentDark,
  favoriteAccentLight,
  gap,
  inset,
  landingColors,
  lightColors,
  radius,
  space,
  typography,
} from "tokens";

// app.config.ts の ios.supportsTablet が false で、アプリは電話だけで動く。
// そのため、役割のトークン（inset・gap・corner）は幅 540px 以下の値（compact）をテーマに置き、
// スタイルからは theme.inset.card のように数値で読む。
const layout = {
  space,
  radius,
  inset: {
    tight: inset.tight.compact,
    snug: inset.snug.compact,
    compact: inset.compact.compact,
    card: inset.card.compact,
    dialog: inset.dialog.compact,
    hero: inset.hero.compact,
  },
  gap: {
    tight: gap.tight.compact,
    inline: gap.inline.compact,
    stack: gap.stack.compact,
    group: gap.group.compact,
    section: gap.section.compact,
  },
  corner: {
    artSmall: corner.artSmall.compact,
    art: corner.art.compact,
    controlSmall: corner.controlSmall.compact,
    control: corner.control.compact,
    attachment: corner.attachment.compact,
    row: corner.row.compact,
    menu: corner.menu.compact,
    popover: corner.popover.compact,
    composer: corner.composer.compact,
    card: corner.card.compact,
    dialog: corner.dialog.compact,
    full: corner.full.compact,
  },
};

const lightTheme = {
  colors: lightColors,
  landing: landingColors,
  favoriteAccents: favoriteAccentLight,
  ...layout,
  typography,
};

const darkTheme = {
  colors: darkColors,
  landing: landingColors,
  favoriteAccents: favoriteAccentDark,
  ...layout,
  typography,
};

const appThemes = {
  light: lightTheme,
  dark: darkTheme,
};

type AppThemes = typeof appThemes;

declare module "react-native-unistyles" {
  export interface UnistylesThemes {
    light: AppThemes["light"];
    dark: AppThemes["dark"];
  }
}

StyleSheet.configure({
  themes: appThemes,
  settings: {
    adaptiveThemes: true,
  },
});
