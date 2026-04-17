import { Platform } from "react-native";

const primaryColor = "#FF6B6B";
const secondaryColor = "#4ECDC4";

export const Colors = {
  light: {
    text: "#1A1A1A",
    textSecondary: "#555D66",
    buttonText: "#FFFFFF",
    tabIconDefault: "#999999",
    tabIconSelected: "#E8444A",
    link: "#E8444A",
    background: "#F5F5F5",
    backgroundRoot: "#F5F5F5",
    backgroundDefault: "#FFFFFF",
    backgroundSecondary: "#F0F0F0",
    backgroundTertiary: "#E5E5E5",
    card: "#FFFFFF",
    cardElevated: "#FFFFFF",
    primary: "#E8444A",
    secondary: "#3BB5AD",
    success: "#2DAA75",
    warning: "#E89B00",
    error: "#E53E4F",
    info: "#4A6CF7",
    renterBadge: "#4A6CF7",
    hostBadge: "#2DAA75",
    border: "#D8D8D8",
    borderLight: "#E8E8E8",
    cardShadow: "rgba(0, 0, 0, 0.12)",
    overlay: "rgba(0, 0, 0, 0.5)",
    inputBackground: "#EBEBEB",
    tabBar: "#FFFFFF",
    headerBackground: "#FFFFFF",
    statusBar: "dark" as const,
    surface1: "rgba(0,0,0,0.04)",
    surface2: "rgba(0,0,0,0.08)",
    surface3: "rgba(0,0,0,0.14)",
    borderSubtle: "rgba(0,0,0,0.12)",
    borderFaint: "rgba(0,0,0,0.08)",
    textFaint: "#8A929A",
    textMuted: "#6E767D",
    overlayDark: "rgba(0,0,0,0.5)",
    overlayStrong: "rgba(0,0,0,0.7)",
    shimmer: "#E9ECEF",
  },
  dark: {
    text: "#FFFFFF",
    textSecondary: "#A0A0A0",
    buttonText: "#FFFFFF",
    tabIconDefault: "#A0A0A0",
    tabIconSelected: primaryColor,
    link: primaryColor,
    background: "#111111",
    backgroundRoot: "#0d0d0d",
    backgroundDefault: "#1a1a1a",
    backgroundSecondary: "#1A1A1A",
    backgroundTertiary: "#3A3A3A",
    card: "#1a1a1a",
    cardElevated: "#222222",
    primary: primaryColor,
    secondary: secondaryColor,
    success: "#3ECF8E",
    warning: "#FFA500",
    error: "#FF4757",
    info: "#5B7FFF",
    renterBadge: "#5B7FFF",
    hostBadge: "#3ECF8E",
    border: "#2A2A2A",
    borderLight: "#2A2A2A",
    cardShadow: "rgba(0, 0, 0, 0.3)",
    overlay: "rgba(0, 0, 0, 0.7)",
    inputBackground: "#2A2A2A",
    tabBar: "#1A1A1A",
    headerBackground: "#1A1A1A",
    statusBar: "light" as const,
    surface1: "rgba(255,255,255,0.04)",
    surface2: "rgba(255,255,255,0.08)",
    surface3: "rgba(255,255,255,0.15)",
    borderSubtle: "rgba(255,255,255,0.07)",
    borderFaint: "rgba(255,255,255,0.05)",
    textFaint: "rgba(255,255,255,0.45)",
    textMuted: "rgba(255,255,255,0.6)",
    overlayDark: "rgba(0,0,0,0.5)",
    overlayStrong: "rgba(0,0,0,0.7)",
    shimmer: "#2A2A2A",
  },
};

export type ThemeColors = typeof Colors.dark;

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
    sans: "system-ui",
    serif: "ui-serif",
    rounded: "ui-rounded",
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded:
      "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
