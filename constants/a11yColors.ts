import { palette } from './tokens';

/**
 * WCAG AA (4.5:1 for normal text) replacements for brand colors, used ONLY where the brand color carried text or sat behind white text.
 * Brand colors themselves (coral palette.coral, teal #4ECDC4) are unchanged and still used for gradients, icons, borders and decoration.
 * This is a minimal fix, not Designer's recolor.
 *
 * old -> new (ratio against the background it is used on):
 *  white text on palette.coral button   2.78  -> same coral fill, dark ink text (#0F172A)  6.43  (matches the in-app Button)
 *  coral text/links on white      2.78  -> #C2281F (tokens.coralText) on white 5.81
 *  teal-dark text on white        2.86  -> #1F7A72 on white/#EEF1F5  5.14 / 4.54
 *  gray text #9CA3AF on white     2.54  -> #636B7A on white/#EEF1F5  5.36 / 4.74
 *  gray text #6C757D on #EEF1F5   4.14  -> #656E76 on white/#EEF1F5  5.19 / 4.58
 *  white text on teal button      1.93  -> dark ink text on #4ECDC4   ~9
 */
export const AA = {
  /** Coral used as text or link color on light backgrounds (tokens.coralText). */
  primaryText: palette.coralText,
  /** Teal used as text on light backgrounds. */
  secondaryText: '#1F7A72',
  /** Secondary body text (was #6C757D). */
  ink2: '#656E76',
  /** Tertiary text and placeholders (was #9CA3AF). */
  ink3: '#636B7A',
  /** Text that sits ON the coral/teal brand fills and gradients (tokens.onPrimary, 6.43:1 on coral, ~9:1 on teal). */
  onBrand: palette.ink,
} as const;
