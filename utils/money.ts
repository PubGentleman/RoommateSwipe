/**
 * Money helpers for rent, deposit and budget inputs (price picker rework, Dec 14 2026).
 * Pure functions only, so they run the same on the phone app and the website and are easy to test.
 */

/** Host monthly rent limits (Errol, Dec 14 2026). */
export const RENT_MIN = 200;
export const RENT_MAX = 50000;

/** Renter budget slider range. BUDGET_NO_LIMIT is the value used today for "no maximum" ($10,000+). */
export const BUDGET_SLIDER_MIN = 0;
export const BUDGET_SLIDER_MAX = 10000;
export const BUDGET_NO_LIMIT = 10001;

export const NY_DEPOSIT_CAP_NOTE = "NY law caps security deposits at one month's rent.";

/**
 * Parse typed money text into whole dollars. Strips $, commas, spaces and anything that isn't a digit
 * (cents are dropped, not rounded up). Returns null when there are no digits.
 */
export function parseMoneyInput(text: string | number | null | undefined): number | null {
  if (text == null) return null;
  if (typeof text === 'number') return Number.isFinite(text) ? Math.floor(Math.abs(text)) : null;
  let s = String(text).trim();
  if (!s) return null;
  // Drop a cents part (".50") so "1850.50" reads as 1850, not 185050.
  s = s.replace(/\.\d*$/, '');
  const digits = s.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

/** "1850" -> "1,850". Empty for null/undefined. */
export function formatMoneyDigits(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  return Math.round(value).toLocaleString('en-US');
}

/** "1850" -> "$1,850". */
export function formatMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  return '$' + formatMoneyDigits(value);
}

/**
 * Format what the user is typing: keep only digits, add commas. "1850" -> "1,850", "$2,3" -> "23".
 * Leading zeros are dropped ("007" -> "7").
 */
export function formatMoneyTyping(text: string): string {
  const digits = String(text ?? '').replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('en-US');
}

export type RentCheck = { ok: boolean; value: number | null; message: string | null };

/**
 * Validate a host rent. `original` is the rent already saved on the listing being edited: if the host
 * leaves it unchanged it is kept as-is, even if it is odd or outside the range (no rounding, legacy rows).
 */
export function checkRent(value: number | null | undefined, original?: number | null): RentCheck {
  if (value == null || !Number.isFinite(value) || value <= 0) {
    return { ok: false, value: null, message: 'Enter the monthly rent.' };
  }
  const v = Math.round(value);
  if (original != null && v === Math.round(original)) return { ok: true, value: v, message: null };
  if (v < RENT_MIN) return { ok: false, value: v, message: `Monthly rent must be at least ${formatMoney(RENT_MIN)}.` };
  if (v > RENT_MAX) return { ok: false, value: v, message: `Monthly rent can't be more than ${formatMoney(RENT_MAX)}.` };
  return { ok: true, value: v, message: null };
}

// ---------------------------------------------------------------- security deposit

/** none = no deposit; required = deposit required, amount agreed later; amount = a set dollar amount. */
export type DepositMode = 'none' | 'required' | 'amount';
export interface DepositValue {
  mode: DepositMode | null;
  amount: number | null;
}

const DEPOSIT_LINE_RE = /(^|\n)[ \t]*Security Deposit:[ \t]*([^\n]*)/i;
const REQUIRED_LINE_RE = /(^|\n)[ \t]*Deposit:[ \t]*Required[^\n]*/i;
const NONE_LINE_RE = /(^|\n)[ \t]*Deposit:[ \t]*None[^\n]*/i;

function isDepositMode(x: unknown): x is DepositMode {
  return x === 'none' || x === 'required' || x === 'amount';
}

/** Read a deposit stored as text in the description (the format used before draft 186). */
export function parseDepositFromDescription(description: string | null | undefined): DepositValue {
  const d = description || '';
  const m = d.match(DEPOSIT_LINE_RE);
  if (m) {
    const raw = m[2].trim();
    if (/^required/i.test(raw)) return { mode: 'required', amount: null };
    if (/^none/i.test(raw)) return { mode: 'none', amount: null };
    const amt = parseMoneyInput(raw);
    if (amt && amt > 0) return { mode: 'amount', amount: amt };
    return { mode: null, amount: null };
  }
  if (REQUIRED_LINE_RE.test(d)) return { mode: 'required', amount: null };
  if (NONE_LINE_RE.test(d)) return { mode: 'none', amount: null };
  return { mode: null, amount: null };
}

/** Remove deposit marker lines from a description (and the "House Rules" marker stays). */
export function stripDepositLines(description: string | null | undefined): string {
  let d = description || '';
  d = d.replace(new RegExp(DEPOSIT_LINE_RE.source, 'gi'), '');
  d = d.replace(new RegExp(REQUIRED_LINE_RE.source, 'gi'), '');
  d = d.replace(new RegExp(NONE_LINE_RE.source, 'gi'), '');
  return d.replace(/\n{3,}/g, '\n\n').trim();
}

/** Split a stored description into the host's own text, the deposit, and the house rules text. */
export function splitListingDescription(description: string | null | undefined): {
  description: string; deposit: DepositValue; houseRules: string;
} {
  const d = description || '';
  const deposit = parseDepositFromDescription(d);
  const rulesIdx = d.search(/(^|\n)[ \t]*House Rules:/i);
  let houseRules = '';
  let body = d;
  if (rulesIdx >= 0) {
    const after = d.slice(rulesIdx);
    houseRules = after.replace(/^\n?[ \t]*House Rules:[ \t]*/i, '').trim();
    body = d.slice(0, rulesIdx);
  }
  return { description: stripDepositLines(body), deposit, houseRules };
}

/**
 * The deposit for a listing: the draft 186 columns when they are set, otherwise the description lines.
 * Works before the migration (columns absent) and after it (legacy rows not yet backfilled).
 */
export function resolveListingDeposit(listing: {
  deposit_mode?: string | null; security_deposit?: number | string | null; description?: string | null;
} | null | undefined): DepositValue {
  if (!listing) return { mode: null, amount: null };
  if (isDepositMode(listing.deposit_mode)) {
    if (listing.deposit_mode === 'amount') {
      const amt = listing.security_deposit == null ? null : Number(listing.security_deposit);
      if (amt != null && Number.isFinite(amt) && amt > 0) return { mode: 'amount', amount: Math.round(amt) };
      return { mode: 'required', amount: null };
    }
    return { mode: listing.deposit_mode, amount: null };
  }
  return parseDepositFromDescription(listing.description);
}

/** Renter/host facing label, or null when the host never said. */
export function depositLabel(dep: DepositValue | null | undefined): string | null {
  if (!dep || !dep.mode) return null;
  if (dep.mode === 'none') return 'No deposit';
  if (dep.mode === 'required') return 'Deposit required';
  if (dep.amount && dep.amount > 0) return `Deposit: ${formatMoney(dep.amount)}`;
  return 'Deposit required';
}

/** Text lines used to store the deposit in the description while the draft 186 columns don't exist. */
export function depositDescriptionLines(dep: DepositValue): string[] {
  if (dep.mode === 'amount' && dep.amount && dep.amount > 0) return [`Security Deposit: ${formatMoney(dep.amount)}`];
  if (dep.mode === 'required') return ['Deposit: Required'];
  if (dep.mode === 'none') return ['Deposit: None'];
  return [];
}

/**
 * Validate the host's deposit choice. An amount must be > 0 and at most one month's rent (NY cap).
 * `original` is the deposit loaded from the listing: an unchanged legacy amount above the cap is kept.
 */
export function checkDeposit(dep: DepositValue, rent: number | null | undefined, original?: DepositValue | null): { ok: boolean; message: string | null } {
  if (!dep.mode) return { ok: true, message: null };
  if (dep.mode !== 'amount') return { ok: true, message: null };
  const amt = dep.amount;
  if (amt == null || !(amt > 0)) return { ok: false, message: 'Enter the deposit amount, or pick "Deposit required".' };
  if (original && original.mode === 'amount' && original.amount === amt) return { ok: true, message: null };
  if (rent != null && rent > 0 && amt > rent) {
    return { ok: false, message: `The deposit can't be more than one month's rent (${formatMoney(rent)}). ${NY_DEPOSIT_CAP_NOTE}` };
  }
  return { ok: true, message: null };
}

// ---------------------------------------------------------------- budget slider mapping

/** Slider step in dollars. Typed values are never snapped to it. */
export const BUDGET_SLIDER_STEP = 50;

/**
 * Position (0..1) of a budget value on the slider track. Values above $10,000 sit at the top ("$10,000+").
 * The no-limit value (10001) is the top.
 */
export function budgetToFraction(value: number | null | undefined, fallback: 'min' | 'max' = 'min'): number {
  if (value == null || !Number.isFinite(value)) return fallback === 'max' ? 1 : 0;
  if (value >= BUDGET_SLIDER_MAX) return 1;
  if (value <= BUDGET_SLIDER_MIN) return 0;
  return (value - BUDGET_SLIDER_MIN) / (BUDGET_SLIDER_MAX - BUDGET_SLIDER_MIN);
}

/**
 * Slider position (0..1) -> budget value, snapped to BUDGET_SLIDER_STEP. The top of the track is the
 * no-limit value for the max handle (10001) and $10,000 for the min handle.
 */
export function fractionToBudget(fraction: number, handle: 'min' | 'max'): number {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  if (f >= 0.999) return handle === 'max' ? BUDGET_NO_LIMIT : BUDGET_SLIDER_MAX;
  const raw = BUDGET_SLIDER_MIN + f * (BUDGET_SLIDER_MAX - BUDGET_SLIDER_MIN);
  const snapped = Math.round(raw / BUDGET_SLIDER_STEP) * BUDGET_SLIDER_STEP;
  return Math.max(BUDGET_SLIDER_MIN, Math.min(BUDGET_SLIDER_MAX, snapped));
}

/** Label for a budget value: "$10,000+" for the no-limit value or anything above $10,000. */
export function formatBudget(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  if (value >= BUDGET_NO_LIMIT || value > BUDGET_SLIDER_MAX) return '$10,000+';
  return formatMoney(value);
}

/** True when a max budget means "no limit" (unset, or the no-limit sentinel, or above $10,000). */
export function isNoLimitMax(value: number | null | undefined): boolean {
  return value == null || !Number.isFinite(value) || value >= BUDGET_NO_LIMIT;
}

/** Positive finite max budget below the 10001 sentinel, or null when unset / "No limit". */
export function finiteBudgetMax(value: number | null | undefined, noLimit?: boolean | null): number | null {
  if (noLimit === true) return null;
  if (value == null || typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value >= BUDGET_NO_LIMIT) return null;
  return value;
}

/**
 * Format a renter's monthly budget range without ever displaying the 10001 "No limit" sentinel.
 */
export function formatBudgetDisplay(params: {
  min?: number | null;
  max?: number | null;
  noLimit?: boolean | null;
  emptyLabel?: string;
  noLimitLabel?: string;
  suffix?: string;
  separator?: string;
  fromLabel?: string;
  upToLabel?: string;
}): string {
  const {
    min: rawMin,
    max: rawMax,
    noLimit,
    emptyLabel = 'Not set',
    noLimitLabel = 'No limit',
    suffix = '',
    separator = '-',
    fromLabel = 'From',
    upToLabel = 'Up to',
  } = params;
  const min = typeof rawMin === 'number' && Number.isFinite(rawMin) && rawMin > 0 ? rawMin : null;
  const explicitNoLimit = noLimit === true || (typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax >= BUDGET_NO_LIMIT);
  const max = finiteBudgetMax(rawMax, noLimit);
  const fmt = (n: number) => '$' + n.toLocaleString('en-US');
  if (min != null && max != null) return `${fmt(min)}${separator}${fmt(max)}${suffix}`;
  if (max != null) return `${upToLabel} ${fmt(max)}${suffix}`;
  if (min != null) return `${fromLabel} ${fmt(min)}${suffix}`;
  if (explicitNoLimit) return noLimitLabel;
  return emptyLabel;
}

// ---------------------------------------------------------------- slider handle geometry

/**
 * Pixel offset (left edge) of a slider handle inside a track of `trackWidth`, so the whole handle stays
 * inside the track: fraction 0 puts the handle's left edge at 0, fraction 1 puts its right edge at trackWidth.
 */
export function thumbLeftForFraction(fraction: number, trackWidth: number, thumbSize: number): number {
  'worklet';
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const travel = Math.max(0, trackWidth - thumbSize);
  return f * travel;
}

/** Center x of a handle inside the track. */
export function thumbCenterForFraction(fraction: number, trackWidth: number, thumbSize: number): number {
  'worklet';
  return thumbLeftForFraction(fraction, trackWidth, thumbSize) + Math.min(thumbSize, trackWidth) / 2;
}

/** Inverse: pointer x within the track -> fraction, using the handle-center travel range. */
export function fractionForPointerX(x: number, trackWidth: number, thumbSize: number): number {
  'worklet';
  const travel = Math.max(1, trackWidth - thumbSize);
  const f = (x - Math.min(thumbSize, trackWidth) / 2) / travel;
  return Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0));
}

/** Drag: fraction after moving `dx` pixels from `startFraction`. */
export function fractionAfterDrag(startFraction: number, dx: number, trackWidth: number, thumbSize: number): number {
  'worklet';
  const travel = Math.max(1, trackWidth - thumbSize);
  const f = startFraction + dx / travel;
  return Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0));
}
