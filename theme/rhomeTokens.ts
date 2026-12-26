/**
 * Rhome design tokens — Direction 3 "Facebook Marketplace & Community Hub".
 * Light mode is active. Dark mode is scaffolded for Phase 2.
 * Coral #FF5A4A always carries ink #111111 (onCoral). Never white on coral.
 *
 * React Native / Expo:
 *   import { rhomeTokens, getRhomeColors } from "./tokens";
 *   const c = getRhomeColors("light");
 *   const styles = StyleSheet.create({
 *     card: { backgroundColor: c.surface, borderRadius: rhomeTokens.radius.card },
 *     primary: { backgroundColor: c.coral, borderRadius: rhomeTokens.radius.pill },
 *     primaryLabel: { color: c.onCoral },
 *   });
 *
 * Web (react-native-web or plain CSS):
 *   Load tokens.css. It defines :root (light) and [data-theme="dark"] custom properties,
 *   e.g. color: var(--rhome-ink); background: var(--rhome-canvas);
 *   Fonts: self-host Plus Jakarta Sans, Inter, Archivo, JetBrains Mono woff2 under public/fonts/.
 */

export type RhomeThemeMode = "light" | "dark";

export const rhomeTokens = {
  "meta": {
    "name": "Rhome Direction 3 — Facebook Marketplace & Community Hub",
    "version": "3.0.0-d3-marketplace",
    "lockedBy": "Direction 3 Facebook Marketplace redesign Dec 26, 2026",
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
      "bg": "#F2F3F5",
      "canvasMarketplace": "#F2F3F5",
      "surface": "#FFFFFF",
      "surface2": "#E4E6EB",
      "ink": "#111111",
      "muted": "#4A4F55",
      "rule": "#E4E6EB",
      "divider": "rgba(17,17,17,0.08)",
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
      "onInk": "#F2F3F5",
      "onInkMuted": "#B8B8B8",
      "onInkAccent": "#FF5A4A"
    },
    "dark": {
      "bg": "#111111",
      "canvasMarketplace": "#111111",
      "surface": "#1A1A1A",
      "surface2": "#262626",
      "ink": "#F4F4F2",
      "muted": "#B8B8B8",
      "rule": "#2E2E2E",
      "divider": "rgba(244,244,242,0.12)",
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
    "bg": "Marketplace canvas background",
    "canvasMarketplace": "App and feed background #F2F3F5",
    "surface": "Elevated cards, header, tab bar, sheets",
    "surface2": "Inputs, chips, table stripes",
    "ink": "Primary text; inverted blocks",
    "muted": "Secondary text and metadata",
    "rule": "Whisper-soft dividers #E4E6EB",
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
        "name": "Plus Jakarta Sans",
        "fallback": "Inter, system-ui, sans-serif",
        "weights": [
          500,
          600,
          700,
          800
        ],
        "expo": "@expo-google-fonts/plus-jakarta-sans"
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
        "size": 48,
        "lineHeight": 54,
        "weight": 800,
        "tracking": -1.2,
        "transform": "none"
      },
      "displayLg": {
        "family": "display",
        "size": 32,
        "lineHeight": 38,
        "weight": 800,
        "tracking": -0.6,
        "transform": "none"
      },
      "heading": {
        "family": "display",
        "size": 24,
        "lineHeight": 30,
        "weight": 700,
        "tracking": -0.3
      },
      "title": {
        "family": "display",
        "size": 20,
        "lineHeight": 26,
        "weight": 700
      },
      "rent": {
        "family": "display",
        "size": 22,
        "lineHeight": 26,
        "weight": 700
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
        "family": "body",
        "size": 14,
        "lineHeight": 18,
        "weight": 500,
        "tracking": 0,
        "transform": "none"
      },
      "tag": {
        "family": "body",
        "size": 14,
        "lineHeight": 18,
        "weight": 600,
        "tracking": 0,
        "transform": "none"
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
    "chip": 999,
    "control": 16,
    "card": 16,
    "media": 16,
    "sheet": 16,
    "pill": 999,
    "notes": "16px cards, media, inputs. 999px pill buttons and filter chips. Circles for avatars, save buttons, and transit bullets."
  },
  "borders": {
    "hairline": 1,
    "strong": 1,
    "ruleColor": "rule",
    "keyline": "Soft elevation instead of ink outlines. Coral CTAs use ink text.",
    "shadow": "0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)",
    "shadowElevated": "0 2px 10px rgba(17,17,17,0.05), 0 12px 32px rgba(17,17,17,0.07)",
    "elevation": 1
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
    "shadow": "0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)",
    "elevation": 1,
    "structure": "Soft layered shadows and whisper dividers on elevated white cards",
    "primaryButton": {
      "fill": "coral",
      "label": "onCoral",
      "border": "none",
      "radius": 999,
      "pressedFill": "coralPressed",
      "minHeight": {
        "android": 48,
        "ios": 44
      }
    },
    "secondaryButton": {
      "fill": "surface",
      "label": "ink",
      "border": "none",
      "radius": 999
    },
    "selected": "Coral tint #FFE9E6 with coral text",
    "card": {
      "radius": 16,
      "border": "none",
      "shadow": "0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)",
      "photoCorners": 16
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
    "style": "Sentence-case pill: Inter 600, soft fill, radius 999, no ink outline",
    "tiltDeg": 0,
    "values": [
      {
        "id": "roomInSharedApt",
        "label": "Room in shared apt"
      },
      {
        "id": "sharedRoom",
        "label": "Shared room"
      },
      {
        "id": "wholeUnit",
        "label": "Whole unit"
      }
    ],
    "replaces": "Card index numbering in the top hairline"
  },
  "piBadge": {
    "fill": "#FFB000",
    "glyph": "π",
    "glyphColor": "#111111",
    "radius": 8,
    "outlineLight": "none",
    "outlineDark": "none (amber is 9.8:1 on #111111)",
    "label": "Pi · Powered by Grok/xAI",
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
    "layout": "2-action bar under a whisper divider",
    "roommateDeck": [
      "Pass",
      "Interested"
    ],
    "listingDeck": [
      "Pass",
      "Message host"
    ],
    "save": "Circular bookmark button in the top-right corner of the photo/header, outline when unsaved, filled when saved",
    "messaging": "Message host",
    "superInterest": "Not in the footer. Paid Super Interest packs are OFF in beta."
  },
  "contrastRules": {
    "bodyTextMin": 4.5,
    "largeTextMin": 3,
    "uiMin": 3,
    "neverWhiteOnCoral": true,
    "coralFillOnLightBg": "Coral fills always pair with ink #111111 text and icons",
    "amberBadgeOnLightBg": "Amber Pi badge always pairs with ink #111111 glyph",
    "report": "qa/contrast-direction-a.json"
  },
  "layout": {
    "displayPoster": 48,
    "displayPosterLineHeight": 1.12,
    "displayPosterTracking": -0.03,
    "displayPage": 32,
    "displayPrice": 28,
    "displayNumeral": 40,
    "dispatchHeight": 0,
    "heroPadY": 28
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

/** Normalized listing-type tag label for Direction 3 sentence-case pills. */
export type ListingTypeTagId = 'roomInSharedApt' | 'sharedRoom' | 'wholeUnit' | 'roommate';
export function getListingTypeTagLabel(roomType?: string | null, isWhole?: boolean): string {
  const t = String(roomType || '').toLowerCase();
  if (isWhole || t === 'entire' || t === 'whole' || t === 'whole_unit' || t === 'entire_place' || t === 'studio' || t === 'apartment') {
    return 'Whole unit';
  }
  if (t === 'shared' || t === 'shared_room' || t === 'shared room') {
    return 'Shared room';
  }
  return 'Room in shared apt';
}
