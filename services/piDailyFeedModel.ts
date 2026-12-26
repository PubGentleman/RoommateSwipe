/**
 * Pi Daily Feed model (CTO-61, Dec 25 2026). Pure, deterministic, $0 AI cost.
 *
 * - Daily picks: at most one Roommate, one Roommate Group and one Listing from LIVE inventory. Never padded or faked.
 * - "Why you match": one plain-English line from the shared matching engine's whyYouMatch reasons (roommate) or from
 *   logistics (budget, neighborhood, move-in) for groups and listings.
 * - Proactive one-tap cards: rent split, swipe-learning filter nudge (ONLY when pi_chat_learning_opt_in === true),
 *   shared-habit icebreaker (prefills the composer, never sends),
 *   NYC beta empty-state rescue.
 *
 * Fair Housing: every line shown on a Pi surface passes piSafeText(), which drops anything mentioning a protected
 * characteristic, and only allow-listed logistics / household-habit fields are ever read.
 */
import { mentionsProtectedCharacteristic } from '../supabase/functions/_shared/matching/fairHousing';
import { formatPiBudget, isNoLimitBudget } from '../utils/piCopy';

// ---------------------------------------------------------------------------------------------------------------
// Guardrails
// ---------------------------------------------------------------------------------------------------------------

/** Extra protected / proxy words the shared matcher does not list but Pi surfaces must never show. */
const PI_EXTRA_BLOCK = /\b(pronouns?|she\/her|he\/him|they\/them|what i do|works? as|job|career|student|income|salary|birth ?day|born in|nurse|doctor|lawyer|teacher|engineer|accountant|banker|bartender|realtor)\b/i;

/** Returns the text when it is safe to show on a Pi surface, otherwise null. */
export function piSafeText(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const s = text.replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (mentionsProtectedCharacteristic(s) || PI_EXTRA_BLOCK.test(s)) return null;
  return s;
}

export const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const firstName = (name: unknown): string => {
  const s = typeof name === 'string' ? name.trim() : '';
  if (!s) return 'Roommate';
  return s.split(/\s+/)[0];
};

const isoDay = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const shortDate = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

/** "No limit" when the budget is null-with-flag or >= 10000; otherwise "$2,000"; null when unknown. */
export function piBudgetText(budget: unknown, noLimitFlag?: boolean | null): string | null {
  const n = num(budget);
  if (n == null && noLimitFlag !== true) return null;
  return formatPiBudget(n, noLimitFlag ?? null);
}

// ---------------------------------------------------------------------------------------------------------------
// Daily picks
// ---------------------------------------------------------------------------------------------------------------

export type PiPickKind = 'roommate' | 'group' | 'listing';

export interface PiDailyPick {
  kind: PiPickKind;
  id: string;
  tag: string;
  title: string;
  price: string | null;
  priceUnit: string | null;
  neighborhood: string | null;
  photoUrl: string | null;
  photos: unknown;
  why: string;
  cta: string;
  score: number | null;
  /** Raw source row, for navigation (never rendered directly). */
  raw: any;
}

export interface ViewerPrefs {
  budgetMax?: number | null;
  budgetNoLimit?: boolean | null;
  moveInDate?: string | null;
  neighborhoods?: string[] | null;
  sleepSchedule?: string | null;
  cleanliness?: unknown;
  guests?: unknown;
  noise?: unknown;
  smoking?: unknown;
}

/** Allow-listed viewer prefs (own profile only). */
export function viewerPrefsFromRows(profile: any, user?: any): ViewerPrefs {
  const p = profile ?? {};
  const u = user ?? {};
  const areas = Array.isArray(p.preferred_neighborhoods) && p.preferred_neighborhoods.length ? p.preferred_neighborhoods
    : Array.isArray(u.preferred_neighborhoods) ? u.preferred_neighborhoods : [];
  const noLimit = p.budget_no_limit === true || isNoLimitBudget(num(p.budget_max));
  return {
    budgetMax: noLimit ? null : num(p.budget_max),
    budgetNoLimit: noLimit,
    moveInDate: isoDay(p.move_in_date),
    neighborhoods: areas.filter((a: any) => typeof a === 'string' && a.trim()).map((a: string) => a.trim()),
    sleepSchedule: typeof p.sleep_schedule === 'string' ? p.sleep_schedule : null,
    cleanliness: p.cleanliness ?? null,
    guests: p.guests ?? p.guest_policy ?? null,
    noise: p.noise_tolerance ?? null,
    smoking: p.smoking ?? null,
  };
}

function budgetPhrase(viewer: ViewerPrefs): string | null {
  if (viewer.budgetNoLimit) return 'your budget is set to No limit';
  if (viewer.budgetMax && viewer.budgetMax > 0) return `your ${usd(viewer.budgetMax)} budget`;
  return null;
}

function joinWhy(parts: Array<string | null | undefined>, fallback: string): string {
  const clean = parts.map((p) => piSafeText(p)).filter((p): p is string => !!p);
  if (!clean.length) return fallback;
  const line = clean.slice(0, 3).join(' · ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Roommate pick from a getSwipeDeck item (carries _match.why from the shared engine). */
export function roommatePickFromDeckItem(item: any, viewer: ViewerPrefs): PiDailyPick | null {
  if (!item?.id) return null;
  const p = item.profile ?? {};
  const reasons: string[] = Array.isArray(item._match?.why?.reasons) ? item._match.why.reasons : [];
  const budget = piBudgetText(p.budget_max, p.budget_no_limit);
  const hood = Array.isArray(p.preferred_neighborhoods) && p.preferred_neighborhoods.length ? String(p.preferred_neighborhoods[0]) : null;
  const photos = Array.isArray(p.photos) && p.photos.length ? p.photos : item.avatar_url ? [item.avatar_url] : [];
  const name = firstName(item.first_name || item.display_name || item.name);
  return {
    kind: 'roommate',
    id: String(item.id),
    tag: 'ROOMMATE',
    title: piSafeText(name) ?? 'Roommate',
    price: budget,
    priceUnit: budget && budget !== 'No limit' ? '/mo budget' : null,
    neighborhood: piSafeText(hood)?.toUpperCase() ?? null,
    photoUrl: typeof photos[0] === 'string' ? photos[0] : null,
    photos,
    why: joinWhy(reasons, 'New on Rhome. Open the profile to see how your household habits line up.'),
    cta: 'Interested · Free',
    score: num(item.compatibility ?? item._match?.score),
    raw: item,
  };
}

export function groupPickFromOpenGroup(g: any, viewer: ViewerPrefs): PiDailyPick | null {
  if (!g?.id) return null;
  const members = Array.isArray(g.members) ? g.members.length : 0;
  const max = num(g.maxSize) ?? members + (num(g.spotsOpen) ?? 0);
  const filled = Math.max(0, max - (num(g.spotsOpen) ?? 0));
  const hoods: string[] = Array.isArray(g.neighborhoods) ? g.neighborhoods.filter((h: any) => typeof h === 'string') : [];
  const overlap = hoods.find((h) => (viewer.neighborhoods ?? []).some((v) => v.toLowerCase() === h.toLowerCase()));
  const gMax = num(g.budgetMax);
  const budgetOk = viewer.budgetNoLimit || (viewer.budgetMax != null && gMax != null && gMax <= viewer.budgetMax) || null;
  const why = joinWhy([
    overlap ? `looking in ${overlap}, one of your areas` : hoods[0] ? `looking in ${hoods[0]}` : null,
    gMax ? (budgetOk ? `group budget up to ${usd(gMax)}, within ${budgetPhrase(viewer) ?? 'your budget'}` : `group budget up to ${usd(gMax)}`) : null,
    (num(g.spotsOpen) ?? 0) > 0 ? `${g.spotsOpen} spot${g.spotsOpen === 1 ? '' : 's'} open` : null,
  ], 'Open roommate group accepting requests.');
  const title = piSafeText(g.groupName) ?? (hoods[0] ? piSafeText(`${hoods[0]} group`) : null) ?? 'Roommate group';
  return {
    kind: 'group',
    id: String(g.id),
    tag: max ? `GROUP · ${filled}/${max} FILLED` : 'GROUP',
    title,
    price: gMax ? usd(gMax) : null,
    priceUnit: gMax ? '/mo per person' : null,
    neighborhood: piSafeText(hoods[0])?.toUpperCase() ?? piSafeText(g.city)?.toUpperCase() ?? null,
    photoUrl: null,
    photos: [],
    why,
    cta: 'View group',
    score: num(g.compatibility),
    raw: g,
  };
}

export function listingTag(l: any): string {
  const rt = String(l?.room_type ?? l?.roomTypeRaw ?? l?.roomType ?? '').toLowerCase();
  const lt = String(l?.listing_type ?? '').toLowerCase();
  if (rt === 'entire' || lt === 'entire' || lt === 'whole' || rt === 'whole') return 'WHOLE APARTMENT';
  if (rt === 'shared' || rt === 'shared_room') return 'SHARED ROOM';
  return 'ROOM IN SHARED APT';
}

export function listingPickFromRow(l: any, viewer: ViewerPrefs, fitReason?: string | null): PiDailyPick | null {
  if (!l?.id) return null;
  if (l.is_active === false || l.is_rented === true || l.is_paused === true) return null;
  const rent = num(l.rent ?? l.price);
  const hood = typeof l.neighborhood === 'string' ? l.neighborhood : null;
  const avail = isoDay(l.available_date ?? l.availableDate);
  const moveIn = viewer.moveInDate;
  let moveText: string | null = null;
  if (avail && moveIn) {
    const diff = Math.round((Date.parse(avail) - Date.parse(moveIn)) / 86400000);
    moveText = Math.abs(diff) <= 14 ? 'available around your move-in date' : diff > 0 ? `available ${shortDate(avail)}, after your move-in` : `available ${shortDate(avail)}`;
  } else if (avail) moveText = `available ${shortDate(avail)}`;
  let budgetText: string | null = null;
  if (rent && viewer.budgetNoLimit) budgetText = 'fits your No limit budget';
  else if (rent && viewer.budgetMax) budgetText = rent <= viewer.budgetMax ? `${usd(rent)}/mo, within ${budgetPhrase(viewer)}` : `${usd(rent - viewer.budgetMax)} over your ${usd(viewer.budgetMax)} budget`;
  const hoodMatch = hood && (viewer.neighborhoods ?? []).some((v) => v.toLowerCase() === hood.toLowerCase());
  const why = fitReason && piSafeText(fitReason)
    ? (piSafeText(fitReason) as string)
    : joinWhy([budgetText, hood ? (hoodMatch ? `in ${hood}, one of your areas` : `in ${hood}`) : null, moveText], 'Active NYC listing. Open it for the full details.');
  const photos = Array.isArray(l.photos) ? l.photos : [];
  return {
    kind: 'listing',
    id: String(l.id),
    tag: listingTag(l),
    title: piSafeText(l.title) ?? 'Listing',
    price: rent ? usd(rent) : null,
    priceUnit: rent ? '/mo' : null,
    neighborhood: piSafeText(hood)?.toUpperCase() ?? null,
    photoUrl: typeof photos[0] === 'string' ? photos[0] : null,
    photos,
    why,
    cta: 'View listing',
    score: null,
    raw: l,
  };
}

/**
 * Up to 3 picks in fixed order: Roommate, Group, Listing. Missing kinds are skipped (never padded).
 * Roommate: highest compatibility. Group: most neighborhood overlap, then newest. Listing: best fit score when given.
 */
export function buildDailyPicks(input: {
  deck?: any[] | null;
  groups?: any[] | null;
  listings?: any[] | null;
  viewer: ViewerPrefs;
  listingFitScore?: (l: any) => number | null;
  listingFitReason?: (l: any) => string | null;
}): PiDailyPick[] {
  const picks: PiDailyPick[] = [];
  const deck = (input.deck ?? []).filter((d) => d?.id);
  if (deck.length) {
    const best = [...deck].sort((a, b) => (num(b.compatibility ?? b._match?.score) ?? 0) - (num(a.compatibility ?? a._match?.score) ?? 0))[0];
    const pick = roommatePickFromDeckItem(best, input.viewer);
    if (pick) picks.push(pick);
  }
  const groups = (input.groups ?? []).filter((g) => g?.id && (num(g.spotsOpen) ?? 1) > 0);
  if (groups.length) {
    const overlap = (g: any) => (Array.isArray(g.neighborhoods) ? g.neighborhoods : []).filter((h: any) =>
      (input.viewer.neighborhoods ?? []).some((v) => typeof h === 'string' && v.toLowerCase() === h.toLowerCase())).length;
    const best = [...groups].sort((a, b) => overlap(b) - overlap(a) || String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))[0];
    const pick = groupPickFromOpenGroup(best, input.viewer);
    if (pick) picks.push(pick);
  }
  const listings = (input.listings ?? []).filter((l) => l?.id && l.is_active !== false && l.is_rented !== true && l.is_paused !== true);
  if (listings.length) {
    let best = listings[0];
    if (input.listingFitScore) {
      best = [...listings].sort((a, b) => (input.listingFitScore!(b) ?? -1) - (input.listingFitScore!(a) ?? -1))[0];
    }
    const pick = listingPickFromRow(best, input.viewer, input.listingFitReason ? input.listingFitReason(best) : null);
    if (pick) picks.push(pick);
  }
  return picks.slice(0, 3);
}

// ---------------------------------------------------------------------------------------------------------------
// Rent split
// ---------------------------------------------------------------------------------------------------------------

export interface RentSplitRow { room: string; descriptor: string; amount: number }
export interface RentSplit { title: string; sub: string; rows: RentSplitRow[]; total: number; basis: 'room_size' | 'equal' }

/**
 * Split a total monthly rent across rooms. By room size (sqft) when every room has a size; otherwise equal shares.
 * Never split by occupant attributes. Amounts are whole dollars and always sum to the total.
 */
export function computeRentSplit(total: number, rooms: Array<{ label?: string | null; sizeSqft?: number | null; windows?: number | null }>): RentSplit | null {
  const t = Math.round(Number(total));
  if (!Number.isFinite(t) || t <= 0 || rooms.length < 2) return null;
  const bySize = rooms.every((r) => num(r.sizeSqft) != null && (num(r.sizeSqft) as number) > 0);
  const weights = rooms.map((r) => (bySize ? (num(r.sizeSqft) as number) : 1));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (t * w) / wsum);
  const amounts = raw.map((x) => Math.floor(x));
  let left = t - amounts.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; left > 0; k++, left--) amounts[order[k % order.length].i] += 1;
  const sizes = rooms.map((r) => num(r.sizeSqft) ?? 0);
  const maxS = Math.max(...sizes);
  const minS = Math.min(...sizes);
  const rows = rooms.map((r, i) => {
    const letter = String.fromCharCode(65 + i);
    let descriptor = 'EQUAL SHARE';
    if (bySize) {
      const s = sizes[i];
      const sizeWord = maxS === minS ? 'SAME SIZE' : s === maxS ? 'LARGE' : s === minS ? 'SMALL' : 'MID';
      const w = num(r.windows);
      descriptor = w != null && w > 0 ? `${sizeWord} · ${w} WIN` : sizeWord;
    }
    return { room: (piSafeText(r.label) ?? `BEDROOM ${letter}`).toUpperCase().slice(0, 18), descriptor, amount: amounts[i] };
  });
  return {
    title: `Split ${usd(t)}/mo ${bySize ? 'by room size' : 'equally'}`,
    sub: bySize ? 'Larger rooms pay a larger share.' : 'Every room pays the same share.',
    rows,
    total: t,
    basis: bySize ? 'room_size' : 'equal',
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Swipe-learning filter nudge (opt-in only)
// ---------------------------------------------------------------------------------------------------------------

export interface FilterNudge {
  pattern: string;
  filters: { maxPrice?: number; neighborhood?: string; listingTypes?: string[] };
  savedCount: number;
}

/**
 * Built ONLY from the viewer's own saved listings, and ONLY when pi_chat_learning_opt_in === true.
 * Needs at least 3 saves that share a pattern.
 */
export function buildFilterNudge(savedListings: any[] | null | undefined, learningOptIn: unknown): FilterNudge | null {
  if (learningOptIn !== true) return null;
  const saved = (savedListings ?? []).filter((l) => l && num(l.rent ?? l.price));
  if (saved.length < 3) return null;
  const rents = saved.map((l) => num(l.rent ?? l.price) as number).sort((a, b) => a - b);
  const median = rents[Math.floor(rents.length / 2)];
  const cap = Math.ceil((median * 1.1) / 50) * 50;
  const under = saved.filter((l) => (num(l.rent ?? l.price) as number) <= cap);
  if (under.length < 3) return null;
  const counts = new Map<string, number>();
  for (const l of under) {
    const h = typeof l.neighborhood === 'string' ? l.neighborhood.trim() : '';
    if (h) counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const hood = top && top[1] >= 2 ? top[0] : null;
  const pattern = piSafeText(`You saved ${under.length} rooms${hood ? ` in ${hood}` : ''} at or under ${usd(cap)}.`);
  if (!pattern) return null;
  return { pattern, filters: { maxPrice: cap, ...(hood ? { neighborhood: hood } : {}) }, savedCount: under.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Shared-habit icebreaker
// ---------------------------------------------------------------------------------------------------------------

const HABIT_FIELDS: Array<{ key: string; label: (v: string) => string | null }> = [
  { key: 'sleep_schedule', label: (v) => (/early/i.test(v) ? 'early schedules' : /night/i.test(v) ? 'night-owl schedules' : null) },
  { key: 'cleanliness', label: (v) => (/^(4|5|very|high|clean)/i.test(v) ? 'a clean shared space' : null) },
  { key: 'noise_tolerance', label: (v) => (/quiet|low/i.test(v) ? 'quiet evenings at home' : null) },
  { key: 'guests', label: (v) => (/rare|never|occasional/i.test(v) ? 'keeping guests occasional' : null) },
  // Pass 21: profiles.smoking is BOOLEAN DEFAULT FALSE, so false / 'no' is also what a skipped question stores.
  // Never turn that default into a "smoke-free home" shared habit. Only a shared positive smoking answer counts.
  { key: 'smoking', label: (v) => (/^(yes|true|only_outside|outside)$/i.test(v) ? 'smoking habits' : null) },
  { key: 'work_hours', label: (v) => (/day|9|regular/i.test(v) ? 'regular daytime work hours' : null) },
];

export interface Icebreaker { matchLine: string; starter: string; habits: string[] }

/** Shared household habits between the viewer and one roommate (allow-listed habit fields only). */
export function buildIcebreaker(viewerProfile: any, otherProfile: any, otherFirstName?: string | null): Icebreaker | null {
  const a = viewerProfile ?? {};
  const b = otherProfile ?? {};
  const habits: string[] = [];
  for (const f of HABIT_FIELDS) {
    const va = a[f.key];
    const vb = b[f.key];
    if (va == null || vb == null || va === '' || vb === '') continue;
    if (String(va).trim().toLowerCase() !== String(vb).trim().toLowerCase()) continue;
    const label = f.label(String(va));
    if (label && piSafeText(label)) habits.push(label);
  }
  if (!habits.length) return null;
  const top = habits.slice(0, 2);
  const joined = top.length === 2 ? `${top[0]} and ${top[1]}` : top[0];
  const name = piSafeText(firstName(otherFirstName ?? ''));
  const hi = name && name !== 'Roommate' ? `Hi ${name}!` : 'Hi!';
  return {
    matchLine: `You both like ${joined}.`,
    starter: `${hi} Pi says we both like ${joined}. Want to compare notes on move-in dates and neighborhoods?`,
    habits: top,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Proactive cards (max 2 shown)
// ---------------------------------------------------------------------------------------------------------------

export type PiActionKind = 'rent_split_proposal' | 'swipe_filter_nudge' | 'shared_habit_icebreaker' | 'nyc_beta_empty_rescue';

export interface PiActionCard {
  kind: PiActionKind;
  label: string;
  title: string;
  sub: string;
  split?: RentSplit;
  groupId?: string | null;
  nudge?: FilterNudge;
  icebreaker?: Icebreaker;
  targetUserId?: string | null;
  targetName?: string | null;
}

export const PI_MAX_ACTION_CARDS = 4;
/** Below this many active listings, the NYC beta inventory counts as thin. */
export const PI_THIN_INVENTORY_MAX = 3;

export function buildActionCards(input: {
  picks: PiDailyPick[];
  activeListingCount: number;
  rentSplit?: { split: RentSplit; groupId?: string | null } | null;
  nudge?: FilterNudge | null;
  learningOptIn: unknown;
  icebreaker?: { data: Icebreaker; targetUserId: string; targetName?: string | null } | null;
  dismissed?: ReadonlySet<string> | string[];
}): PiActionCard[] {
  const dismissed = input.dismissed instanceof Set ? input.dismissed : new Set(input.dismissed ?? []);
  const cards: PiActionCard[] = [];
  const thin = input.picks.length === 0 || input.activeListingCount <= PI_THIN_INVENTORY_MAX;
  if (thin) {
    cards.push({
      kind: 'nyc_beta_empty_rescue',
      label: 'NOTHING NEW TODAY',
      title: input.picks.length === 0 ? 'No new picks match your filters today' : 'Only a few picks today',
      sub: 'NYC beta: widen by one subway stop or get alerts for new rooms.',
    });
  }
  if (input.rentSplit?.split) {
    cards.push({
      kind: 'rent_split_proposal',
      label: 'RENT SPLIT · PI SUGGESTS',
      title: input.rentSplit.split.title,
      sub: input.rentSplit.split.sub,
      split: input.rentSplit.split,
      groupId: input.rentSplit.groupId ?? null,
    });
  }
  // Strict gate: the swipe-learning nudge only exists when the renter turned Pi learning ON.
  if (input.learningOptIn === true && input.nudge) {
    cards.push({
      kind: 'swipe_filter_nudge',
      label: 'FILTER NUDGE',
      title: 'Add a filter from your recent saves?',
      sub: input.nudge.pattern,
      nudge: input.nudge,
    });
  }
  if (input.icebreaker) {
    cards.push({
      kind: 'shared_habit_icebreaker',
      label: 'SHARED HABIT',
      title: 'You share a household habit',
      sub: input.icebreaker.data.matchLine,
      icebreaker: input.icebreaker.data,
      targetUserId: input.icebreaker.targetUserId,
      targetName: input.icebreaker.targetName ?? null,
    });
  }
  return cards.filter((c) => !dismissed.has(c.kind)).slice(0, PI_MAX_ACTION_CARDS);
}

/** Day key in America/New_York, so dismissals reset each NY day. */
export function nyDayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
