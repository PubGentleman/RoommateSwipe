/**
 * Listing Intro Helper (CTO-145, Errol Dec 26 2026; intro framing + Fair Housing tweaks per Brainstorm review).
 * Prefill-only, renter-side.
 *
 * Builds a friendly, structured intro message to the host / agent from the SAFE parts of the renter's own profile,
 * lets the renter fill or change anything, shows a preview of exactly what the host / agent will receive, and only
 * sends when the renter taps "Send intro". It is an intro message, not a formal rental application.
 *
 * Fair Housing & privacy invariants (never auto-pulled, never in an intro):
 *   gender, age, birthday, zodiac sign, occupation (NYCHRL lawful occupation / lawful source of income),
 *   raw income or credit score, private work address / commute prefs (work_location, renter_commute_prefs),
 *   email, phone, last name. Only the allow-listed keys below are ever read from the profile rows.
 */
import { formatFriendlyMoveInDate } from './dateUtils';
import { leaseTermLabel } from './leaseTerm';
import { resolveAppRole, isHostSide } from './roleAccess';
import { MESSAGE_MAX_LENGTH } from './messageLimits';

/** The only profile keys the helper may read. Anything else on the row is ignored. */
export const DRAFT_SAFE_USER_KEYS = ['display_name', 'first_name', 'bio', 'move_in_timeline'] as const;
export const DRAFT_SAFE_PROFILE_KEYS = [
  'move_in_date', 'budget_min', 'budget_max', 'lease_duration', 'household_size', 'desired_roommate_count',
  'apartment_search_type', 'profile_note',
] as const;

/** Keys that must never appear in a draft, whatever the source. Used by the guard and the tests. */
export const DRAFT_FORBIDDEN_KEYS = [
  'gender', 'gender_self_description', 'age', 'birthday', 'date_of_birth', 'dob', 'zodiac_sign', 'zodiac_sign_selected',
  'occupation', 'what_i_do', 'annual_income', 'income', 'credit_score',
  'work_location', 'work_address', 'renter_commute_prefs', 'commute_prefs', 'email', 'phone',
] as const;

export type DraftFieldKey = 'name' | 'moveIn' | 'budget' | 'leaseTerm' | 'household' | 'bio';

export const DRAFT_CORE_FIELDS: ReadonlyArray<{ key: DraftFieldKey; label: string; multiline?: boolean }> = [
  { key: 'name', label: 'Your name' },
  { key: 'moveIn', label: 'Move-in date' },
  { key: 'budget', label: 'Budget' },
  { key: 'leaseTerm', label: 'Lease term' },
  { key: 'household', label: 'Who is moving in' },
  { key: 'bio', label: 'Short intro', multiline: true },
];

export type DraftFields = Record<DraftFieldKey, string>;

/** Safe, optional readiness toggles. No raw income or credit numbers are ever collected. */
export type DraftOptional = {
  incomeDocsReady: boolean;
  referencesReady: boolean;
  readyToTour: boolean;
  note: string;
};

export const READINESS_TOGGLES: ReadonlyArray<{ key: 'incomeDocsReady' | 'referencesReady' | 'readyToTour'; label: string }> = [
  { key: 'incomeDocsReady', label: 'Income/guarantor docs ready' },
  { key: 'referencesReady', label: 'References ready' },
  { key: 'readyToTour', label: 'Ready to tour' },
];

export type ApplicationDraft = {
  fields: DraftFields;
  /** Which core fields came from the profile (shown as "From your profile"). */
  fromProfile: Record<DraftFieldKey, boolean>;
  optional: DraftOptional;
};

export const OPTIONAL_LABEL = 'Optional (only needed if the host asks)';

const clean = (v: unknown): string => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

function pick(row: any, keys: readonly string[]): Record<string, any> {
  const out: Record<string, any> = {};
  if (!row || typeof row !== 'object') return out;
  for (const k of keys) if (row[k] != null) out[k] = row[k];
  return out;
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

export function draftBudgetText(min: unknown, max: unknown): string {
  const a = Number(min);
  const b = Number(max);
  const aOk = Number.isFinite(a) && a > 0;
  const bOk = Number.isFinite(b) && b > 0;
  if (aOk && bOk && a <= b) return a === b ? `${money(a)}/mo` : `${money(a)}-${money(b)}/mo`;
  if (bOk) return `Up to ${money(b)}/mo`;
  if (aOk) return `From ${money(a)}/mo`;
  return '';
}

export function draftHouseholdText(profile: Record<string, any>): string {
  const size = Number(profile.household_size);
  if (Number.isFinite(size) && size >= 1) return size === 1 ? 'Just me (1 person)' : `${size} people`;
  const mates = Number(profile.desired_roommate_count);
  if (Number.isFinite(mates) && mates >= 1) return `Me + ${mates} roommate${mates === 1 ? '' : 's'}`;
  if (profile.apartment_search_type === 'entire_apartment') return 'Just me';
  return '';
}

function draftName(user: Record<string, any>): string {
  // Other people see "First L." (display_name). Use that, never the last name.
  const dn = clean(user.display_name);
  if (dn) return dn;
  return clean(user.first_name).split(' ')[0] || '';
}

/**
 * Build the initial draft from the renter's own users row and profiles row.
 * Partial or empty profiles are fine: missing fields stay blank and are asked for (still optional).
 */
export function buildApplicationDraft(userRow: any, profileRow: any): ApplicationDraft {
  const u = pick(userRow, DRAFT_SAFE_USER_KEYS);
  const p = pick(profileRow, DRAFT_SAFE_PROFILE_KEYS);
  const moveIn = formatFriendlyMoveInDate(p.move_in_date) || clean(u.move_in_timeline);
  const fields: DraftFields = {
    name: draftName(u),
    moveIn: clean(moveIn),
    budget: draftBudgetText(p.budget_min, p.budget_max),
    leaseTerm: clean(leaseTermLabel(p.lease_duration)),
    household: draftHouseholdText(p),
    bio: clean(u.bio) || clean(p.profile_note),
  };
  const fromProfile = {} as Record<DraftFieldKey, boolean>;
  for (const f of DRAFT_CORE_FIELDS) fromProfile[f.key] = fields[f.key].length > 0;
  return {
    fields,
    fromProfile,
    optional: { incomeDocsReady: false, referencesReady: false, readyToTour: false, note: '' },
  };
}

/** Core fields the profile did not fill (the helper asks only for these, and they stay optional). */
export function missingDraftFields(draft: ApplicationDraft): DraftFieldKey[] {
  return DRAFT_CORE_FIELDS.filter((f) => !draft.fromProfile[f.key]).map((f) => f.key);
}

export type DraftListing = { id: string; title?: string | null; hostId?: string | null; assignedAgentId?: string | null };

/** The exact intro message the host / agent receives. Blank fields and unticked toggles are left out. */
export function buildDraftPreview(draft: ApplicationDraft, listing?: DraftListing | null): string {
  const f = draft.fields;
  const o = draft.optional;
  const title = clean(listing?.title);
  const lines: string[] = [];
  lines.push(title ? `Hi! I'm interested in ${title}.` : "Hi! I'm interested in this listing.");
  const detail: Array<[string, string]> = [
    ['Name', f.name],
    ['Move-in', f.moveIn],
    ['Budget', f.budget],
    ['Lease term', f.leaseTerm],
    ['Moving in', f.household],
  ];
  const filled = detail.filter(([, v]) => clean(v));
  if (filled.length) {
    lines.push('');
    for (const [k, v] of filled) lines.push(`${k}: ${clean(v)}`);
  }
  if (clean(f.bio)) {
    lines.push('');
    lines.push(`About me: ${clean(f.bio)}`);
  }
  const extra: string[] = [];
  for (const t of READINESS_TOGGLES) if (o[t.key]) extra.push(t.label);
  if (extra.length) {
    lines.push('');
    lines.push(...extra);
  }
  if (clean(o.note)) {
    lines.push('');
    lines.push(clean(o.note));
  }
  return lines.join('\n').slice(0, MESSAGE_MAX_LENGTH);
}

/** Optional fields never block. The only requirement is a non-empty message within the chat limit. */
export function canSubmitDraft(previewText: string): { ok: boolean; reason?: string } {
  const t = (previewText || '').trim();
  if (!t) return { ok: false, reason: 'Your message is empty.' };
  if (t.length > MESSAGE_MAX_LENGTH) return { ok: false, reason: `Messages can be up to ${MESSAGE_MAX_LENGTH.toLocaleString('en-US')} characters.` };
  return { ok: true };
}

/**
 * Who sees the helper: a signed-in renter (or a host account switched to renter mode) on someone else's listing.
 * Hidden when signed out, for host / agent / company side, and on your own listing.
 */
export function canShowApplicationDraft(input: {
  viewer: { id?: string | null; role?: string | null; hostType?: string | null; activeMode?: string | null } | null | undefined;
  listing: { hostId?: string | null; assignedAgentId?: string | null } | null | undefined;
}): boolean {
  const v = input.viewer;
  if (!v?.id || !input.listing) return false;
  if (isHostSide(resolveAppRole(v as any))) return false;
  const ids = [input.listing.hostId, input.listing.assignedAgentId].filter(Boolean).map(String);
  if (ids.includes(String(v.id))) return false;
  return true;
}

/** Individual host vs agent/company listing: both use the same renter-side helper and the same send path. */
export function draftRecipientId(listing: { hostId?: string | null } | null | undefined): string | null {
  return listing?.hostId ? String(listing.hostId) : null;
}
