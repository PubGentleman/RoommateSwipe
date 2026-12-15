/**
 * Renter "move basics" (matching gaps, Dec 15 2026): move-in date, budget (an amount or "No limit") and lease length + flexibility.
 * Pure and deterministic, no imports: the same file runs on the phone, the website and in Edge Functions (Deno).
 *
 * Storage (draft 193):
 *   profiles.move_in_date     date (existing)
 *   profiles.budget_max       integer (existing). 0 / null used to mean "not answered" (159 + 56 rows on Dec 15 2026).
 *   profiles.budget_no_limit  boolean NEW. true = the renter chose "No limit" on the $0-$10k+ slider. budget_max is then null.
 *   profiles.lease_duration   text (existing). Canonical values below; legacy '1_year' / '3_months' are still read.
 *   profiles.lease_flexible   boolean NEW. null = not answered.
 */

/** Slider range: $0 to $10,000+. The top of the track is "No limit" (utils/money.ts BUDGET_NO_LIMIT = 10001). */
export const MOVE_BUDGET_SLIDER_MAX = 10000;
export const MOVE_BUDGET_NO_LIMIT_VALUE = 10001;
/** Smallest real budget we accept (a $0 budget is "not answered", never a valid answer). */
export const MOVE_BUDGET_MIN = 100;

export type LeaseWant = 'month_to_month' | '6_months' | '12_months' | '24_months';
export const LEASE_WANT_OPTIONS: ReadonlyArray<{ value: LeaseWant; label: string; months: number }> = [
  { value: 'month_to_month', label: 'Month-to-month', months: 1 },
  { value: '6_months', label: '6 months', months: 6 },
  { value: '12_months', label: '12 months', months: 12 },
  { value: '24_months', label: '24 months', months: 24 },
];

const LEASE_MONTHS: Record<string, number> = {
  month_to_month: 1, '1_month': 1, '3_months': 3, '6_months': 6, '1_year': 12, '12_months': 12, '2_years': 24, '24_months': 24,
};

/** Months for any stored lease value (renter or listing), or null. */
export function leaseMonthsOf(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  return LEASE_MONTHS[v.trim().toLowerCase()] ?? null;
}

/** Canonical renter value for a stored one ('1_year' -> '12_months'), or null. */
export function normalizeLeaseWant(v: unknown): LeaseWant | null {
  const m = leaseMonthsOf(v);
  if (m == null) return null;
  if (m <= 1) return 'month_to_month';
  if (m <= 6) return '6_months';
  if (m <= 12) return '12_months';
  return '24_months';
}

export type BudgetAnswer = { kind: 'amount'; max: number } | { kind: 'no_limit' } | null;

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(/[^0-9.]/g, '')) : Number(v);
  return v != null && v !== '' && Number.isFinite(n) ? n : null;
};

/**
 * The renter's budget answer from a profiles row. budget_no_limit wins; a budget at/above the slider's no-limit value also
 * reads as "No limit"; 0 / empty is "not answered" (null).
 */
export function budgetAnswerOf(row: Record<string, any> | null | undefined): BudgetAnswer {
  const r = row ?? {};
  if (r.budget_no_limit === true || r.budgetNoLimit === true) return { kind: 'no_limit' };
  const max = num(r.budget_max ?? r.budgetMax ?? r.budget_per_person_max);
  if (max == null || max <= 0) return null;
  if (max >= MOVE_BUDGET_NO_LIMIT_VALUE) return { kind: 'no_limit' };
  return { kind: 'amount', max };
}

const isoDate = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

export type MoveBasicsMissing = 'moveIn' | 'budget';

/** What a renter still has to answer before matching can use their move basics. Drives the onboarding gate and the prompt. */
export function moveBasicsMissing(row: Record<string, any> | null | undefined): MoveBasicsMissing[] {
  const out: MoveBasicsMissing[] = [];
  if (!isoDate((row ?? {}).move_in_date ?? (row ?? {}).moveInDate)) out.push('moveIn');
  if (!budgetAnswerOf(row)) out.push('budget');
  return out;
}

/** Form state used by components/MoveBasicsFields.tsx (web + phone). */
export interface MoveBasicsForm {
  /** YYYY-MM-DD or '' */
  moveInDate: string;
  /** Whole dollars, or null when nothing picked yet. Ignored when noLimit. */
  budgetMax: number | null;
  noLimit: boolean;
  lease: LeaseWant | null;
  /** null = not answered */
  leaseFlexible: boolean | null;
}

export const EMPTY_MOVE_BASICS: MoveBasicsForm = { moveInDate: '', budgetMax: null, noLimit: false, lease: null, leaseFlexible: null };

export function moveBasicsFromRow(row: Record<string, any> | null | undefined): MoveBasicsForm {
  const r = row ?? {};
  const b = budgetAnswerOf(r);
  return {
    moveInDate: isoDate(r.move_in_date ?? r.moveInDate) ?? '',
    budgetMax: b?.kind === 'amount' ? b.max : null,
    noLimit: b?.kind === 'no_limit',
    lease: normalizeLeaseWant(r.lease_duration ?? r.leaseDuration),
    leaseFlexible: typeof r.lease_flexible === 'boolean' ? r.lease_flexible : typeof r.leaseFlexible === 'boolean' ? r.leaseFlexible : null,
  };
}

/** Local "today" as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * First problem with the form, or null. Move-in date and budget are required (no $0, no empty); "No limit" is a valid budget.
 * A move-in date may be in the past only when it was already on file (we never block someone who already moved their date by).
 */
export function moveBasicsProblem(f: MoveBasicsForm, opts: { now?: Date; savedMoveIn?: string | null } = {}): string | null {
  if (!isoDate(f.moveInDate)) return 'Add your move-in date';
  const today = todayIso(opts.now);
  const max = (() => { const d = opts.now ? new Date(opts.now) : new Date(); d.setFullYear(d.getFullYear() + 2); return todayIso(d); })();
  if (f.moveInDate < today && f.moveInDate !== (opts.savedMoveIn ?? '')) return 'Pick a move-in date from today on';
  if (f.moveInDate > max) return 'Pick a move-in date within the next 2 years';
  if (!f.noLimit) {
    if (f.budgetMax == null || !Number.isFinite(f.budgetMax) || f.budgetMax <= 0) return 'Set your monthly budget, or choose No limit';
    if (f.budgetMax < MOVE_BUDGET_MIN) return `Set a budget of at least $${MOVE_BUDGET_MIN}, or choose No limit`;
  }
  return null;
}

/**
 * profiles columns to write. budget_no_limit / lease_flexible are draft-193 columns (stripped while the flag is off).
 * "No limit" also writes budget_max = 10001 (the slider's existing no-limit value), so the answer survives with the flag off
 * and every older reader that compares budget_max against rent still treats it as unlimited.
 */
export function moveBasicsToSave(f: MoveBasicsForm): Record<string, any> {
  const out: Record<string, any> = {
    move_in_date: isoDate(f.moveInDate),
    budget_no_limit: !!f.noLimit,
    budget_max: f.noLimit ? MOVE_BUDGET_NO_LIMIT_VALUE : (f.budgetMax != null ? Math.round(Math.min(f.budgetMax, MOVE_BUDGET_SLIDER_MAX)) : null),
  };
  if (f.lease) out.lease_duration = f.lease;
  if (f.leaseFlexible !== null) out.lease_flexible = f.leaseFlexible;
  return out;
}

/** Short summary for chips and Pi payloads: "Moves in Feb 1 · $2,000/mo · 12 months (flexible)". */
export function moveBasicsSummary(f: MoveBasicsForm): string {
  const parts: string[] = [];
  if (isoDate(f.moveInDate)) parts.push(`Moves in ${f.moveInDate}`);
  if (f.noLimit) parts.push('No budget limit');
  else if (f.budgetMax) parts.push(`$${Math.round(f.budgetMax).toLocaleString('en-US')}/mo`);
  const l = LEASE_WANT_OPTIONS.find((o) => o.value === f.lease);
  if (l) parts.push(`${l.label}${f.leaseFlexible ? ' (flexible)' : ''}`);
  else if (f.leaseFlexible) parts.push('Flexible lease');
  return parts.join(' · ');
}
