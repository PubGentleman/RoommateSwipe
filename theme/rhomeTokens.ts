/**
 * Rhome design tokens — Direction A+ Option 1 "Signal Coral" (locked).
 * Light mode is active. Dark mode is scaffolded for Phase 2.
 * Coral #FF5A4A always carries ink #111111 (onCoral). Never white on coral.
 *
 * React Native / Expo:
 *   import { rhomeTokens, getRhomeColors } from "./tokens";
 *   const c = getRhomeColors("light");
 *   const styles = StyleSheet.create({
 *     card: { backgroundColor: c.surface, borderWidth: rhomeTokens.borders.hairline, borderColor: c.rule, borderRadius: rhomeTokens.radius.none },
 *     primary: { backgroundColor: c.coral, borderWidth: 1, borderColor: c.ink, borderRadius: rhomeTokens.radius.control },
 *     primaryLabel: { color: c.onCoral },
 *   });
 *   Shadows: never set shadow* or elevation > 0. Use 1px hairlines.
 *
 * Web (react-native-web or plain CSS):
 *   Load tokens.css. It defines :root (light) and [data-theme="dark"] custom properties,
 *   e.g. color: var(--rhome-ink); border: var(--rhome-hairline);
 *   Fonts: self-host Archivo, Inter, JetBrains Mono woff2 under public/fonts/.
 */

export type RhomeThemeMode = "light" | "dark";

export const rhomeTokens = {
  "meta": {
    "name": "Rhome Direction A+ — Signal Coral",
    "version": "1.1.0-a-plus-locked",
    "lockedBy": "Errol, Direction A+ Option 1 Signal Coral locked Dec 26, 2026",
    "status": "Wired into central theme tokens. Light mode active.",
    "brand": {
      "coral": "#FF5A4A",
      "ink": "#111111",
      "onCoral": "#111111"
    },
    "retired": {
      "piAccent": "Replaced by flat amber Pi badge. No retired Pi accent or blue AI styling."
    }
  },
  "activeMode": "light",
  "darkModeStatus": "Scaffolded for Phase 2. Do not enable until Errol approves dark mode.",
  "colors": {
    "light": {
      "bg": "#F4F4F2",
      "surface": "#FFFFFF",
      "surface2": "#E8E8E4",
      "ink": "#111111",
      "muted": "#4A4F55",
      "rule": "#111111",
      "borderStrong": "#6B737C",
      "coral": "#FF5A4A",
      "coralPressed": "#E8402F",
      "onCoral": "#111111",
      "coralText": "#C62F28",
      "coralTint": "#FFE9E6",
      "amber": "#FFB000",
      "onAmber": "#111111",
      "amberText": "#7A4B00",
      "amberTint": "#FFF1D6",
      "success": "#166534",
      "error": "#B91C1C",
      "info": "#1D4ED8",
      "inkBand": "#111111",
      "inkBand2": "#1A1A1A",
      "onInk": "#F4F4F2",
      "onInkMuted": "#B8B8B8",
      "onInkAccent": "#FF5A4A"
    },
    "dark": {
      "bg": "#111111",
      "surface": "#1A1A1A",
      "surface2": "#262626",
      "ink": "#F4F4F2",
      "muted": "#B8B8B8",
      "rule": "#F4F4F2",
      "borderStrong": "#8A8A8A",
      "coral": "#FF5A4A",
      "coralPressed": "#E8402F",
      "onCoral": "#111111",
      "coralText": "#FF5A4A",
      "coralTint": "#35201E",
      "amber": "#FFB000",
      "onAmber": "#111111",
      "amberText": "#FFB000",
      "amberTint": "#3A2E12",
      "success": "#3ECF8E",
      "error": "#FF7A85",
      "info": "#8EA2FF",
      "inkBand": "#111111",
      "inkBand2": "#1A1A1A",
      "onInk": "#F4F4F2",
      "onInkMuted": "#B8B8B8",
      "onInkAccent": "#FF5A4A"
    }
  },
  "colorUsage": {
    "bg": "Screen background",
    "surface": "Cards, header, tab bar, sheets",
    "surface2": "Inputs, chips, table stripes",
    "ink": "Primary text; inverted blocks",
    "muted": "Secondary text, mono metadata",
    "rule": "1px structural hairlines (replace drop shadows)",
    "borderStrong": "Input and outlined-button borders (UI >= 3:1)",
    "coral": "Primary action fill, Interested, hero band",
    "coralPressed": "Pressed coral",
    "onCoral": "Text/icons on coral. Never white.",
    "coralText": "Coral text, links, active tab label",
    "coralTint": "Selected row / soft coral highlight",
    "amber": "Pi badge fill only",
    "onAmber": "Pi glyph / text on amber",
    "amberText": "Pi text/links on surfaces",
    "amberTint": "Pi panel background",
    "success": "Verified / success",
    "error": "Error / destructive",
    "info": "Info"
  },
  "typography": {
    "families": {
      "display": {
        "name": "Archivo",
        "fallback": "system-ui, sans-serif",
        "weights": [
          700,
          800,
          900
        ],
        "expo": "@expo-google-fonts/archivo"
      },
      "body": {
        "name": "Inter",
        "fallback": "system-ui, sans-serif",
        "weights": [
          400,
          500,
          600
        ],
        "expo": "@expo-google-fonts/inter"
      },
      "mono": {
        "name": "JetBrains Mono",
        "fallback": "ui-monospace, monospace",
        "weights": [
          400,
          500,
          700
        ],
        "expo": "@expo-google-fonts/jetbrains-mono",
        "features": [
          "tabular figures for rent, minutes, dates, counters"
        ]
      }
    },
    "scale": {
      "displayXl": {
        "family": "display",
        "size": 56,
        "lineHeight": 56,
        "weight": 900,
        "tracking": -1.5,
        "transform": "uppercase"
      },
      "displayLg": {
        "family": "display",
        "size": 40,
        "lineHeight": 42,
        "weight": 900,
        "tracking": -1,
        "transform": "uppercase"
      },
      "heading": {
        "family": "display",
        "size": 28,
        "lineHeight": 32,
        "weight": 800,
        "tracking": -0.5
      },
      "title": {
        "family": "display",
        "size": 20,
        "lineHeight": 24,
        "weight": 800
      },
      "rent": {
        "family": "display",
        "size": 28,
        "lineHeight": 30,
        "weight": 800
      },
      "body": {
        "family": "body",
        "size": 16,
        "lineHeight": 24,
        "weight": 400
      },
      "bodySm": {
        "family": "body",
        "size": 14,
        "lineHeight": 20,
        "weight": 400
      },
      "label": {
        "family": "body",
        "size": 14,
        "lineHeight": 18,
        "weight": 600
      },
      "meta": {
        "family": "mono",
        "size": 12,
        "lineHeight": 16,
        "weight": 500,
        "tracking": 0.4,
        "transform": "uppercase"
      },
      "tag": {
        "family": "mono",
        "size": 11,
        "lineHeight": 14,
        "weight": 700,
        "tracking": 0.6,
        "transform": "uppercase"
      }
    },
    "webLoading": "Self-host woff2 under public/fonts/ (not node_modules) so wrangler pages deploy cannot strip them.",
    "nativeLoading": "Bundle with the expo-font config plugin."
  },
  "spacing": {
    "base": 4,
    "scale": {
      "xs": 4,
      "sm": 8,
      "md": 12,
      "lg": 16,
      "xl": 24,
      "xxl": 32,
      "xxxl": 48,
      "huge": 64
    }
  },
  "radius": {
    "none": 0,
    "chip": 2,
    "control": 4,
    "sheet": 8,
    "pill": 999,
    "notes": "0 default. 2 chips/tags. 4 buttons/inputs/Pi badge. 8 sheets/modals only. Circles only for transit bullets and toggles."
  },
  "borders": {
    "hairline": 1,
    "strong": 1,
    "ruleColor": "rule",
    "keyline": "1px ink outline on coral fills and on the amber Pi badge on light surfaces",
    "shadow": "none",
    "elevation": 0
  },
  "icons": {
    "library": "Lucide",
    "packages": [
      "lucide-react-native",
      "react-native-svg"
    ],
    "strokeWidth": 1.75,
    "sizes": [
      20,
      24
    ],
    "web": "Inline SVG. Do not use @expo/vector-icons font files.",
    "bookmark": {
      "outline": "Bookmark",
      "filled": "Bookmark filled (save state)"
    }
  },
  "breakpoints": {
    "mobile": {
      "max": 767,
      "layout": "Single column, bottom tab bar. Sidebar becomes a drawer opened from a header button and never overlays /explore."
    },
    "tablet": {
      "min": 768,
      "max": 1199,
      "layout": "Icon rail or collapsible sidebar + content."
    },
    "desktop": {
      "min": 1200,
      "layout": "Full sidebar + content + optional right context panel."
    }
  },
  "componentRules": {
    "shadow": "none",
    "elevation": 0,
    "structure": "1px ink hairline rules instead of shadows",
    "primaryButton": {
      "fill": "coral",
      "label": "onCoral",
      "border": "1px solid ink on light surfaces",
      "radius": 4,
      "pressedFill": "coralPressed",
      "minHeight": {
        "android": 48,
        "ios": 44
      }
    },
    "secondaryButton": {
      "fill": "surface",
      "label": "ink",
      "border": "1px solid ink",
      "radius": 4
    },
    "selected": "Coral fill or 4px coral left bar",
    "card": {
      "radius": 0,
      "border": "1px solid rule",
      "shadow": "none",
      "photoCorners": 0
    },
    "motion": {
      "durationMs": [
        120,
        180
      ],
      "reducedMotion": "respect"
    }
  },
  "listingTypeTags": {
    "style": "Flat boxed tag: mono uppercase, 1px ink border, radius 2, no tilt, no double rule, no card index numbers",
    "tiltDeg": 0,
    "values": [
      {
        "id": "roomInSharedApt",
        "label": "ROOM IN SHARED APT"
      },
      {
        "id": "sharedRoom",
        "label": "SHARED ROOM"
      },
      {
        "id": "wholeUnit",
        "label": "WHOLE UNIT"
      }
    ],
    "replaces": "Card index numbering in the top hairline"
  },
  "piBadge": {
    "fill": "#FFB000",
    "glyph": "π",
    "glyphColor": "#111111",
    "radius": 4,
    "outlineLight": "1px solid #111111",
    "outlineDark": "none (amber is 9.8:1 on #111111)",
    "label": "PI · POWERED BY GROK/xAI",
    "assets": [
      "icons/pi-badge-light.svg",
      "icons/pi-badge-light-128.png",
      "icons/pi-badge-dark.svg",
      "icons/pi-badge-dark-128.png"
    ],
    "rules": [
      "No glow, no gradient, no retired Pi accent.",
      "Always paired with the π glyph and a text label."
    ]
  },
  "cardFooter": {
    "layout": "2-action bar under a 1px ink hairline",
    "roommateDeck": [
      "Pass",
      "Interested"
    ],
    "listingDeck": [
      "Pass",
      "Message host · Free"
    ],
    "save": "Bookmark icon button in the top-right corner of the photo/header, outline when unsaved, filled when saved",
    "messaging": "Message host is free",
    "superInterest": "Not in the footer. Paid Super Interest packs are OFF in beta."
  },
  "contrastRules": {
    "bodyTextMin": 4.5,
    "largeTextMin": 3,
    "uiMin": 3,
    "neverWhiteOnCoral": true,
    "coralFillOnLightBg": "2.80:1, so coral buttons and coral fills carry a 1px ink keyline on light surfaces",
    "amberBadgeOnLightBg": "1.66:1, so the Pi badge carries a 1px ink outline on light surfaces",
    "report": "qa/contrast-direction-a.json"
  },
  "layout": {
    "displayPoster": 92,
    "displayPosterLineHeight": 0.88,
    "displayPosterTracking": -0.045,
    "displayPage": 40,
    "displayPrice": 64,
    "displayNumeral": 112,
    "dispatchHeight": 32,
    "heroPadY": 20
  }
} as const;

export type RhomeTokens = typeof rhomeTokens;
export type RhomeColorToken = keyof typeof rhomeTokens.colors.light;

/** Active mode is light until dark mode is approved for Phase 2. */
export function getRhomeColors(mode: RhomeThemeMode = rhomeTokens.activeMode) {
  return rhomeTokens.colors[mode];
}


/** Official MTA subway bullet colors & high-contrast text labels. */
export const SUBWAY_LINE_COLORS: Record<string, { bg: string; fg: string }> = {
  '1': { bg: '#EE352E', fg: '#FFFFFF' },
  '2': { bg: '#EE352E', fg: '#FFFFFF' },
  '3': { bg: '#EE352E', fg: '#FFFFFF' },
  '4': { bg: '#00933C', fg: '#FFFFFF' },
  '5': { bg: '#00933C', fg: '#FFFFFF' },
  '6': { bg: '#00933C', fg: '#FFFFFF' },
  '7': { bg: '#B933AD', fg: '#FFFFFF' },
  A: { bg: '#0039A6', fg: '#FFFFFF' },
  C: { bg: '#0039A6', fg: '#FFFFFF' },
  E: { bg: '#0039A6', fg: '#FFFFFF' },
  B: { bg: '#FF6319', fg: '#111111' },
  D: { bg: '#FF6319', fg: '#111111' },
  F: { bg: '#FF6319', fg: '#111111' },
  M: { bg: '#FF6319', fg: '#111111' },
  G: { bg: '#6CBE45', fg: '#111111' },
  J: { bg: '#996633', fg: '#FFFFFF' },
  Z: { bg: '#996633', fg: '#FFFFFF' },
  L: { bg: '#A7A9AC', fg: '#111111' },
  N: { bg: '#FCCC0A', fg: '#111111' },
  Q: { bg: '#FCCC0A', fg: '#111111' },
  R: { bg: '#FCCC0A', fg: '#111111' },
  W: { bg: '#FCCC0A', fg: '#111111' },
  S: { bg: '#808183', fg: '#FFFFFF' },
};

export function getSubwayColor(line: string): { bg: string; fg: string } {
  const key = String(line || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 1);
  return SUBWAY_LINE_COLORS[key] || { bg: '#4A4F55', fg: '#FFFFFF' };
}

/** Normalized listing-type tag label per locked Direction A spec. */
export type ListingTypeTagId = 'roomInSharedApt' | 'sharedRoom' | 'wholeUnit' | 'roommate';
export function getListingTypeTagLabel(roomType?: string | null, isWhole?: boolean): string {
  const t = String(roomType || '').toLowerCase();
  if (isWhole || t === 'entire' || t === 'whole' || t === 'whole_unit' || t === 'entire_place' || t === 'studio' || t === 'apartment') {
    return 'WHOLE UNIT';
  }
  if (t === 'shared' || t === 'shared_room' || t === 'shared room') {
    return 'SHARED ROOM';
  }
  return 'ROOM IN SHARED APT';
}
