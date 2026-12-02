/**
 * WCAG AA (4.5:1 for normal text) replacements for brand colors, used ONLY where the brand color carried text or sat behind white text.
 * Brand colors themselves (coral #FF6B6B, teal #4ECDC4) are unchanged and still used for gradients, icons, borders and decoration.
 * This is a minimal fix, not Designer's recolor.
 *
 * old -> new (ratio against the background it is used on):
 *  white text on #FF6B6B button   2.78  -> white text on #D7333D     4.74
 *  coral text/links on white      2.78  -> #C42B35 on white/#EEF1F5  5.61 / 4.95
 *  teal-dark text on white        2.86  -> #1F7A72 on white/#EEF1F5  5.14 / 4.54
 *  gray text #9CA3AF on white     2.54  -> #636B7A on white/#EEF1F5  5.36 / 4.74
 *  gray text #6C757D on #EEF1F5   4.14  -> #656E76 on white/#EEF1F5  5.19 / 4.58
 *  white text on teal button      1.93  -> #1A1A1A text on #4ECDC4   8.99
 */
export const AA = {
  /** Fill for primary buttons that carry white text. */
  primaryFill: '#D7333D',
  /** Coral used as text or link color on light backgrounds. */
  primaryText: '#C42B35',
  /** Teal used as text on light backgrounds. */
  secondaryText: '#1F7A72',
  /** Secondary body text (was #6C757D). */
  ink2: '#656E76',
  /** Tertiary text and placeholders (was #9CA3AF). */
  ink3: '#636B7A',
  /** Text on the teal/coral brand gradients. */
  onBrand: '#1A1A1A',
} as const;
