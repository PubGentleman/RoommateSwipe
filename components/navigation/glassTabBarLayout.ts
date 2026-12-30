/**
 * Layout math for the labeled glass tab bar (Designer spec, FINAL labeled section, Dec 30 2026).
 * Pure functions so web and, later, native can share them and tests can check them directly.
 * All sizes are px / dp.
 */

export type GlassTabName = 'Places' | 'Dashboard' | 'Roommates' | 'Groups' | 'Messages';

export const GLASS_LABELED = {
  height: 70,
  radius: 35,
  icon: 26,
  iconLabelGap: 2,
  labelSize: 14,
  labelLineHeight: 18,
  selectedTop: 4,
  selectedHeight: 62,
  maxWidth: 426,
  minBottom: 12,
  contentGap: 16,
} as const;

/** Minimum label widths (Inter 14) reserved per tab so labels never wrap or shrink. */
export const GLASS_RESERVED_WIDTH: Record<GlassTabName, number> = {
  Places: 48,
  Roommates: 84,
  Groups: 52,
  Messages: 72,
  Dashboard: 77,
};

/** Distance from the screen bottom to the capsule: the safe-area inset, or 12 when there is none. */
export function glassBottomDistance(safeBottom: number): number {
  return safeBottom > 0 ? safeBottom : GLASS_LABELED.minBottom;
}

/** Scroll content bottom padding: bar height + bottom distance + 16 (98 at inset 0, 120 at inset 34). */
export function glassScrollPadding(safeBottom: number): number {
  return GLASS_LABELED.height + glassBottomDistance(safeBottom) + GLASS_LABELED.contentGap;
}

/** Capsule width for the labeled bar. */
export function glassLabeledBarWidth(screenWidth: number, tabNames: readonly GlassTabName[]): number {
  const narrow = screenWidth < 360;
  const full = Math.min(screenWidth - (narrow ? 12 : 24), GLASS_LABELED.maxWidth);
  const n = tabNames.length;
  if (n >= 4) return full;
  const sum = tabNames.reduce((a, t) => a + (GLASS_RESERVED_WIDTH[t] ?? 60), 0);
  return Math.min(full, Math.max(n * 88 + 8, sum + n * 16 + 8));
}

export interface GlassTabLayout {
  barWidth: number;
  pad: number;
  widths: number[];
  /** Left edge of each tab inside the capsule. */
  xs: number[];
}

/** Tab widths: equal if every reserved width + 4 fits; otherwise reserved width plus an equal share of the rest. */
export function glassLabeledTabLayout(screenWidth: number, tabNames: readonly GlassTabName[]): GlassTabLayout {
  const narrow = screenWidth < 360;
  const barWidth = glassLabeledBarWidth(screenWidth, tabNames);
  const pad = narrow ? 2 : 4;
  const n = Math.max(1, tabNames.length);
  const avail = barWidth - pad * 2;
  let widths = tabNames.map(() => avail / n);
  const mins = tabNames.map((t) => Math.max(44, (GLASS_RESERVED_WIDTH[t] ?? 60) + 4));
  if (mins.some((m) => m > avail / n)) {
    const base = tabNames.map((t) => Math.max(44, GLASS_RESERVED_WIDTH[t] ?? 60));
    const sum = base.reduce((a, b) => a + b, 0);
    widths = base.map((m) => m + (avail - sum) / n);
  }
  const xs: number[] = [];
  let x = pad;
  for (const w of widths) {
    xs.push(x);
    x += w;
  }
  return { barWidth, pad, widths, xs };
}

/** Unread badge text: hidden for 0 / missing / negative, exact to 99, then 99+. */
export function glassBadgeText(count: number | null | undefined): string | null {
  const n = Number(count) || 0;
  if (n <= 0) return null;
  return n > 99 ? '99+' : String(Math.floor(n));
}

/** Labeled badge: icon shifts left only (never down). */
export function glassBadgeShift(text: string | null): number {
  if (!text) return 0;
  return text.length === 1 ? -6 : text.length === 2 ? -9 : -14;
}

/** Badge left offset inside the 26px icon box (from the prototype CSS: left 18 / 16 / 12 on a 28px icon, scaled). */
export function glassBadgeLeft(text: string | null): number {
  if (!text) return 18;
  return text.length === 1 ? 18 : text.length === 2 ? 16 : 12;
}
