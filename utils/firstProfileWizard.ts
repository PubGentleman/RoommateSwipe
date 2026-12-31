/**
 * First-time renter profile wizard (web). Pure logic, unit tested in tests/firstProfileWizard.test.tsx.
 * Approved by Errol, Dec 2 2026 5:09 PM ET (onboarding-redesign-proposal-1202.md, all recommended picks):
 *   short required core + optional boost, at least ONE photo, NYC neighborhood chips only, own-card payoff with anonymous counts.
 * Rules this file must keep:
 *   - Gender is optional: it never blocks Continue, never counts toward progress and never lowers a score.
 *   - Birthday is NOT asked here. The birthday gate (screens/auth/BirthdayGateScreen.tsx) runs first and is the only place it is collected.
 *   - No new data fields: every value maps to an existing column (users name / gender / bio / city / avatar_url, profiles.photos / preferred_neighborhoods).
 *   - No age / zodiac, no gender preference here (that stays on the boost tour with Legal's one-time confirm).
 */
import { getNeighborhoodsForCity, type Neighborhood } from '../constants/neighborhoods';
import type { GenderFieldValue } from '../constants/genderFieldCopy';
import { joinNameParts, nameFieldErrors, NAME_PART_MAX_CHARS } from './signupValidation';

export { NAME_PART_MAX_CHARS };

export const MIN_PROFILE_PHOTOS = 1;
/** Onboarding photo step only. Existing users with one photo are not blocked elsewhere. */
export const ONBOARDING_MIN_PROFILE_PHOTOS = 2;
export const MAX_PROFILE_PHOTOS = 6;
export const BIO_MIN_CHARS = 20;
export const BIO_MAX_CHARS = 500;
export const MAX_AREAS = 5;

export type WizardStepId = 'photo' | 'name' | 'gender' | 'bio' | 'areas' | 'transit';

export interface WizardStep {
  id: WizardStepId;
  required: boolean;
  title: string;
  subtitle: string;
}

export const WIZARD_STEPS: readonly WizardStep[] = [
  { id: 'photo', required: true, title: 'First impressions matter', subtitle: 'Add at least one photo. Your first photo is the one people see first.' },
  { id: 'name', required: true, title: 'What should people call you?', subtitle: 'Other renters see your first name on your card.' },
  { id: 'gender', required: false, title: 'Gender', subtitle: 'Optional. Skip it if you like.' },
  { id: 'bio', required: false, title: 'Tell roommates about you', subtitle: 'A couple of sentences is plenty. Tap a starter to get going.' },
  { id: 'areas', required: true, title: 'Where in New York?', subtitle: `Pick up to ${MAX_AREAS} neighborhoods. Rhome is NYC-only during the beta.` },
  { id: 'transit', required: false, title: 'Trains and commute', subtitle: "Optional. Pick the lines you want to be near and, if you like, where you work or study. You can skip this if you're not sure yet." },
] as const;

export const PAYOFF_INDEX = WIZARD_STEPS.length; // the screen after the last question

export interface WizardDraft {
  photos: string[];
  /** "First Last" (kept for the preview card and completeness checks). */
  fullName: string;
  /** Separate required name boxes (Errol, Dec 7 2026). Saved to the existing first/last columns; full name = "First Last". */
  firstName: string;
  lastName: string;
  gender?: GenderFieldValue | 'self_describe';
  /** Text for "Self-describe" (users.gender_self_description, private). */
  genderSelfDescription?: string;
  bio: string;
  areas: string[];
  /** Preferred subway lines (profiles.preferred_trains). Commute/work place is saved separately, privately, via useCommuteDraft. */
  trains: string[];
}

export const EMPTY_DRAFT: WizardDraft = { photos: [], fullName: '', firstName: '', lastName: '', gender: undefined, bio: '', areas: [], trains: [] };

/** NYC beta: the five boroughs only (the shared list also has two New Jersey entries, which are left out here). Labels are stored, same as native. */
export const NYC_AREA_OPTIONS: Neighborhood[] = getNeighborhoodsForCity('New York').filter((n) => n.borough !== 'NJ');
export const NYC_AREA_LABELS = new Set(NYC_AREA_OPTIONS.map((n) => n.label));

export function areasByBorough(): Array<{ borough: string; areas: Neighborhood[] }> {
  const out: Array<{ borough: string; areas: Neighborhood[] }> = [];
  for (const n of NYC_AREA_OPTIONS) {
    const b = n.borough || 'Other';
    let g = out.find((x) => x.borough === b);
    if (!g) { g = { borough: b, areas: [] }; out.push(g); }
    g.areas.push(n);
  }
  return out;
}

/** Tap a neighborhood chip: toggles it; adding past the cap is a no-op (the UI says why). Unknown labels are ignored. */
export function toggleArea(current: string[], label: string): string[] {
  if (current.includes(label)) return current.filter((a) => a !== label);
  if (!NYC_AREA_LABELS.has(label) || current.length >= MAX_AREAS) return current;
  return [...current, label];
}

/** Stored areas from an older profile can be free text; keep only the chips this screen can show. */
export function sanitizeAreas(stored: unknown): string[] {
  if (!Array.isArray(stored)) return [];
  const out: string[] = [];
  for (const v of stored) {
    if (typeof v === 'string' && NYC_AREA_LABELS.has(v) && !out.includes(v) && out.length < MAX_AREAS) out.push(v);
  }
  return out;
}

export function stepComplete(id: WizardStepId, d: WizardDraft): boolean {
  switch (id) {
    case 'photo': return d.photos.length >= ONBOARDING_MIN_PROFILE_PHOTOS;
    case 'name': { const e = nameFieldErrors(d.firstName, d.lastName); return !e.firstName && !e.lastName; }
    case 'gender': return true; // optional: a skip is a complete answer
    case 'bio': return d.bio.trim().length >= BIO_MIN_CHARS;
    case 'areas': return d.areas.length >= 1;
    case 'transit': return true; // optional: skip or any answer is a complete step
  }
}

/** Continue is enabled when the step's requirement is met. Optional steps can always continue. */
export function canContinue(id: WizardStepId, d: WizardDraft): boolean {
  const step = WIZARD_STEPS.find((s) => s.id === id);
  return !step || !step.required || stepComplete(id, d);
}

/** What still blocks Continue, in plain words (shown under the button, never as a pop-up). */
export function continueHint(id: WizardStepId, d: WizardDraft): string | null {
  if (canContinue(id, d)) return null;
  switch (id) {
    case 'photo': return 'Add at least 2 clear photos of yourself.';
    case 'name': { const e = nameFieldErrors(d.firstName, d.lastName); return e.firstName && e.lastName ? 'Enter your first and last name to continue.' : e.firstName ? 'Enter your first name to continue.' : 'Enter your last name to continue.'; }
    case 'bio': { const left = BIO_MIN_CHARS - d.bio.trim().length; return `${left} more character${left === 1 ? '' : 's'} to go.`; }
    case 'areas': return 'Pick at least one neighborhood.';
    default: return null;
  }
}

/** Real progress: required answers given / required answers. Gender and transit are excluded on purpose (skipping never lowers it). */
export function requiredProgress(d: WizardDraft): { done: number; total: number; pct: number } {
  const req = WIZARD_STEPS.filter((s) => s.required);
  const done = req.filter((s) => stepComplete(s.id, d)).length;
  return { done, total: req.length, pct: Math.round((done / req.length) * 100) };
}

/** True when the person already saved a transit answer (lines on the profile, or a private commute row). */
export function hasTransitAnswers(d: WizardDraft, opts?: { hasCommute?: boolean }): boolean {
  return (d.trains?.length ?? 0) > 0 || !!opts?.hasCommute;
}

/**
 * Skip writes nothing (no empty private commute row, no clearing of trains).
 * Save writes preferred_trains and calls the same private commute save the questionnaire uses.
 */
export function transitSavePlan(action: 'save' | 'skip', d: WizardDraft): { trains?: string[]; saveCommute: boolean } {
  if (action === 'skip') return { saveCommute: false };
  return { trains: d.trains, saveCommute: true };
}

/** Save-and-resume: first unfinished required step; if those are done but transit was never answered, open on transit; otherwise the payoff. */
export function resumeIndex(d: WizardDraft, opts?: { hasCommute?: boolean }): number {
  const i = WIZARD_STEPS.findIndex((s) => s.required && !stepComplete(s.id, d));
  if (i !== -1) return i;
  const t = WIZARD_STEPS.findIndex((s) => s.id === 'transit');
  if (t !== -1 && !hasTransitAnswers(d, opts)) return t;
  return PAYOFF_INDEX;
}

/** Short cheer shown after a step is saved. Based only on what is done, so it is never untrue. */
export function milestoneAfter(id: WizardStepId, d: WizardDraft): string | null {
  const p = requiredProgress(d);
  if (id === 'photo' && stepComplete('photo', d)) return 'Looking good. Your card has a face.';
  if (p.done === p.total) return 'Your profile is ready.';
  if (p.done * 2 >= p.total && id !== 'gender') return 'Halfway there. This is what people will see.';
  return null;
}

/** Apply a first/last edit to the draft, keeping fullName = "First Last". */
export function withNameParts(d: WizardDraft, patch: { firstName?: string; lastName?: string }): WizardDraft {
  const firstName = patch.firstName ?? d.firstName;
  const lastName = patch.lastName ?? d.lastName;
  return { ...d, firstName, lastName, fullName: joinNameParts(firstName, lastName) };
}

/** First name only for the preview card (what other renters see first). */
export function previewFirstName(fullName: string): string {
  const cleaned = fullName.trim();
  const hadTag = /^[\[(<{]/.test(cleaned);
  const words = cleaned.replace(/[\[\](){}<>"'`]/g, ' ').split(/\s+/).filter(Boolean);
  const effective = hadTag && words.length > 1 && /^(TEST|QA|DEMO)$/i.test(words[0]) ? words.slice(1) : words;
  return (effective[0] || '').slice(0, 30);
}

export const BIO_STARTERS: ReadonlyArray<{ label: string; text: string }> = [
  { label: 'I work from home', text: "I work from home, so I'm around during the day, but I keep to myself and wear headphones." },
  { label: "I'm pretty quiet", text: "I'm on the quieter side. I like peaceful evenings and keeping shared spaces clean." },
  { label: 'I love cooking', text: 'I love cooking and usually make extra. Happy to share with a roommate who likes good food.' },
  { label: 'Looking for friends', text: 'Looking for roommates who could become actual friends, not just people who split rent.' },
];

/** Tapping a starter appends it (or fills an empty box). Capped at BIO_MAX_CHARS. */
export function applyBioStarter(current: string, text: string): string {
  const base = current.trim();
  const next = base ? `${base} ${text}` : text;
  return next.slice(0, BIO_MAX_CHARS);
}

/* ---------------- payoff (aggregate counts) ---------------- */

/**
 * Aggregate counts come ONLY from the server, already bucketed (draft 68, NOT applied). Until that draft is applied and this flag is
 * flipped, the client never calls it and shows the static message below. Never a list of people, never an exact small number.
 */
export const ONBOARDING_AREA_COUNTS_ENABLED = false;

export type CountBucket = 'none' | 'few' | '10+' | '25+' | '50+' | '100+';
export interface AreaCounts { renters: CountBucket; listings: CountBucket }

const BUCKETS: CountBucket[] = ['none', 'few', '10+', '25+', '50+', '100+'];
export function parseAreaCounts(raw: unknown): AreaCounts | null {
  const r = Array.isArray(raw) ? raw[0] : raw;
  if (!r || typeof r !== 'object') return null;
  const renters = (r as any).renters_bucket;
  const listings = (r as any).listings_bucket;
  if (!BUCKETS.includes(renters) || !BUCKETS.includes(listings)) return null;
  return { renters, listings };
}

function phrase(b: CountBucket, one: string, many: string): string | null {
  if (b === 'none' || b === 'few') return null;
  return `${b} ${many}`;
}

/** Honest payoff lines. null counts (flag off, error, or tiny numbers) -> the static message; nothing is invented. */
export function payoffLines(counts: AreaCounts | null, areas: string[]): { headline: string; detail: string } {
  const where = areas.length === 1 ? areas[0] : areas.length > 1 ? 'your neighborhoods' : 'New York';
  const static_ = {
    headline: "You're all set.",
    detail: `Your card is ready. Rhome is in its NYC beta, so the number of people in ${where} is still growing. Answer a few more questions so you're ready when new people join.`,
  };
  if (!counts) return static_;
  const r = phrase(counts.renters, 'renter', `renters looking in ${where}`);
  const l = phrase(counts.listings, 'listing', `active listings in ${where}`);
  if (!r && !l) return static_;
  return { headline: "You're all set.", detail: [r, l].filter(Boolean).join(' and ') + '.' };
}

/** Which optional boost tour / next setup step fits the path the renter picked ("I'm not sure yet" is stored as with_roommates). */
export function boostRouteFor(searchType: string | null | undefined): 'WebRoommateOnboarding' | 'WebPlaceSeekerOnboarding' | 'WebMyGroup' {
  if (searchType === 'have_group') return 'WebMyGroup';
  return searchType === 'solo' || searchType === 'entire_apartment' ? 'WebPlaceSeekerOnboarding' : 'WebRoommateOnboarding';
}

/* ---------------- real completeness for the Edit profile screen ---------------- */

export interface CompletenessFields {
  photos: string[]; fullName: string; bio: string; city: string; areas?: string[];
  cleanliness: number | null; noise: number | null; sleepSchedule: string; interests: string[];
  guests: string; smoking: string; pets: string;
}

/** Weighted checklist (own view only). Gender and birthday are not items: gender is optional and birthday is required by the gate. */
export function profileCompleteness(f: CompletenessFields): { pct: number; missing: string[] } {
  const items: Array<[string, boolean]> = [
    ['A photo', f.photos.length >= MIN_PROFILE_PHOTOS],
    ['Your name', !!f.fullName.trim()],
    ['A bio of 20+ characters', f.bio.trim().length >= BIO_MIN_CHARS],
    ['Where you want to live', !!f.city.trim() || (f.areas?.length ?? 0) > 0],
    ['Cleanliness', f.cleanliness !== null],
    ['Noise tolerance', f.noise !== null],
    ['Sleep schedule', !!f.sleepSchedule],
    ['3+ interests', f.interests.length >= 3],
    ['House rules', !!f.guests && !!f.smoking && !!f.pets],
  ];
  const done = items.filter(([, ok]) => ok).length;
  return { pct: Math.round((done / items.length) * 100), missing: items.filter(([, ok]) => !ok).map(([k]) => k) };
}

/** The wizard is for a renter's first profile only. Hosts and anyone already complete keep the Edit profile screen. */
export function shouldUseFirstProfileWizard(user: { role?: string | null; onboardingStep?: string | null } | null | undefined): boolean {
  return !!user && user.role === 'renter' && user.onboardingStep === 'profile';
}

/**
 * Edit profile / Profile completeness from the saved rows (get_my_user + get_my_profile).
 * Same checklist as profileCompleteness. Fixes:
 *  - pet answers: the new pet questions count when fully answered; otherwise an explicit saved legacy answer
 *    (profiles.pets, e.g. 'no_pets') counts as answered, unless it is flagged for review (pets_needs_review).
 *  - smoking is a boolean column (false = "no"), so it is judged by type, not truthiness.
 */
export function petsAnsweredInRow(p: Record<string, any> | null | undefined): boolean {
  const r = p || {};
  if (r.has_pets != null && r.pets_okay != null && r.pet_allergy != null && (r.has_pets === false || (Array.isArray(r.pet_kinds) && r.pet_kinds.length > 0))) return true;
  if (r.pets_needs_review === true) return false;
  return typeof r.pets === 'string' && r.pets.trim().length > 0;
}

export function smokingAnswerInRow(v: unknown): string {
  if (v === true) return 'yes';
  if (v === false) return 'no';
  return typeof v === 'string' ? v : '';
}

export function completenessFromRows(
  userRow: Record<string, any> | null | undefined,
  profileRow: Record<string, any> | null | undefined,
  opts: { photos?: string[]; petsFormComplete?: boolean } = {},
): { pct: number; missing: string[] } {
  const u = userRow || {};
  const p = profileRow || {};
  const photos = opts.photos ?? (Array.isArray(p.photos) ? p.photos.filter((x: unknown) => typeof x === 'string' && x) : []);
  const photoList = photos.length ? photos : (typeof u.avatar_url === 'string' && /^https?:\/\//.test(u.avatar_url) ? [u.avatar_url] : []);
  const hoods = [p.preferred_neighborhoods, u.preferred_neighborhoods].find((a) => Array.isArray(a) && a.length) as string[] | undefined;
  const areas = [...(hoods || []), ...(u.neighborhood ? [String(u.neighborhood)] : [])];
  const petsOk = opts.petsFormComplete ?? petsAnsweredInRow(p);
  return profileCompleteness({
    photos: photoList,
    fullName: String(u['full' + '_name'] || u.display_name || ''),
    bio: String(u.bio || ''),
    city: String(u.city || u.location || ''),
    areas,
    cleanliness: typeof p.cleanliness === 'number' ? p.cleanliness : null,
    noise: typeof p.noise_tolerance === 'number' ? p.noise_tolerance : null,
    sleepSchedule: p.sleep_schedule || '',
    interests: Array.isArray(p.interests) ? p.interests : [],
    guests: p.guests || '',
    smoking: smokingAnswerInRow(p.smoking),
    pets: petsOk ? 'answered' : '',
  });
}
