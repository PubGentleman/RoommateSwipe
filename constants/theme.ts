import { Platform } from "react-native";
import { lightColors, darkColors } from "./tokens";


// Light/dark palettes now live in constants/tokens.ts (one source; both pass 4.5:1 — tests/theme.test.ts).
export const Colors = { light: lightColors, dark: darkColors };

export type ThemeColors = typeof darkColors;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  inputHeight: 48,
  buttonHeight: 52,
  fabSize: 56,
  swipeButtonSize: 60,
  swipeButtonSmall: 48,
};

export const BorderRadius = {
  small: 8,
  medium: 12,
  large: 16,
  full: 9999,
};

export const Typography = {
  hero: {
    fontSize: 34,
    fontWeight: "700" as const,
  },
  h1: {
    fontSize: 28,
    fontWeight: "700" as const,
  },
  h2: {
    fontSize: 22,
    fontWeight: "600" as const,
  },
  h3: {
    fontSize: 18,
    fontWeight: "600" as const,
  },
  body: {
    fontSize: 16,
    fontWeight: "400" as const,
  },
  caption: {
    fontSize: 14,
    fontWeight: "400" as const,
  },
  small: {
    fontSize: 12,
    fontWeight: "400" as const,
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: "Inter",
    display: "Plus Jakarta Sans",
    serif: "ui-serif",
    rounded: "ui-rounded",
    mono: "JetBrains Mono",
  },
  default: {
    sans: "Inter",
    display: "Plus Jakarta Sans",
    serif: "serif",
    rounded: "normal",
    mono: "JetBrains Mono",
  },
  web: {
    sans: "'Inter', system-ui, sans-serif",
    display: "'Plus Jakarta Sans', Inter, system-ui, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded:
      "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
});


