/**
 * Pure helpers and D3 design tokens for Rhome's Host Tabs (Dec 29, 2026 D3 spec).
 * Strictly Fair Housing compliant: never exposes age, birthday, occupation, zodiac, or gender on host views.
 */

export const HOST_D3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  coral: '#FF5A4A',
  inkOnCoral: '#111111',
  deepCoral: '#C62F28',
  ink: '#111111',
  secondary: '#5F6368',
  tint: '#FFE9E6',
  border: 'rgba(17,17,17,0.08)',
  hairline: 'rgba(17,17,17,0.06)',
  line: '#E5E7EB',
} as const;

export const HOST_FORBIDDEN_FIELDS = ['age', 'birthday', 'birth_date', 'dob', 'occupation', 'job', 'job_title', 'zodiac', 'zodiac_sign', 'gender', 'sex'] as const;

export interface HostSafeRenterCard {
  id: string;
  displayName: string;
  firstName: string;
  initials: string;
  photos: string[];
  neighborhood: string;
  budgetLabel: string;
  budgetMin: number | null;
  budgetMax: number | null;
  moveInLabel: string;
  bio: string;
  lifestyleTags: string[];
  matchScore: number | null;
  cleanliness?: string;
  sleepSchedule?: string;
  smoking?: string;
  pets?: string;
}

/** First name + last initial only (e.g. "Iris X."), never leaking full last name or forbidden fields. */
export function formatHostSafeName(raw: {
  first_name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  display_name?: string | null;
  name?: string | null;
} | null | undefined, fallback = 'Renter'): { displayName: string; firstName: string; initials: string } {
  const first = String(raw?.first_name ?? raw?.firstName ?? '').trim();
  const last = String(raw?.lastName ?? '').trim();
  if (first) {
    const lastInit = last ? last[0].toUpperCase() + '.' : '';
    const displayName = lastInit ? `${first} ${lastInit}` : first;
    const initials = (first[0] + (last ? last[0] : '')).toUpperCase();
    return { displayName, firstName: first, initials };
  }
  const full = String(raw?.display_name ?? raw?.name ?? '').trim();
  if (!full || full.includes('@')) {
    return { displayName: fallback, firstName: fallback, initials: fallback[0]?.toUpperCase() || 'R' };
  }
  const parts = full.split(/\s+/).filter(Boolean);
  const f = parts[0] || fallback;
  const l = parts.length > 1 ? parts[parts.length - 1] : '';
  const displayName = l ? `${f} ${l[0].toUpperCase()}.` : f;
  const initials = (f[0] + (l ? l[0] : '')).toUpperCase();
  return { displayName, firstName: f, initials };
}

function cleanMoveIn(raw: unknown): string {
  if (!raw) return 'Flexible';
  const s = String(raw).trim();
  if (!s) return 'Flexible';
  if (/flexible|asap|immediate/i.test(s)) return s;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[d.getMonth()]} ${d.getDate()}`;
  }
  return s.slice(0, 24);
}

function formatBudget(min?: number | null, max?: number | null): string {
  const lo = Number(min || 0);
  const hi = Number(max || 0);
  if (lo > 0 && hi > 0 && hi !== lo) {
    return `$${lo.toLocaleString()} – $${hi.toLocaleString()}/mo`;
  }
  if (hi > 0) return `Up to $${hi.toLocaleString()}/mo`;
  if (lo > 0) return `$${lo.toLocaleString()}/mo`;
  return 'Budget flexible';
}

function collectLifestyleTags(profile: any): {
  tags: string[];
  cleanliness?: string;
  sleepSchedule?: string;
  smoking?: string;
  pets?: string;
} {
  const pd = profile?.profile_data || profile?.profileData || profile || {};
  const tags: string[] = [];
  const cleanliness = pd.cleanliness || pd.cleanliness_level || profile?.cleanliness;
  const sleep = pd.sleep_schedule || pd.sleepSchedule || profile?.sleep_schedule;
  const smoking = pd.smoking || pd.smoking_preference || profile?.smoking;
  const pets = pd.pets || pd.pet_preference || profile?.pets;

  if (cleanliness) tags.push(`Cleanliness: ${String(cleanliness).replace(/_/g, ' ')}`);
  if (sleep) tags.push(`Sleep: ${String(sleep).replace(/_/g, ' ')}`);
  if (smoking) tags.push(`Smoking: ${String(smoking).replace(/_/g, ' ')}`);
  if (pets) tags.push(`Pets: ${String(pets).replace(/_/g, ' ')}`);

  if (Array.isArray(pd.lifestyle_tags)) {
    for (const t of pd.lifestyle_tags) {
      const s = String(t || '').trim();
      if (s && !tags.includes(s) && tags.length < 6) tags.push(s);
    }
  }
  return {
    tags: tags.slice(0, 5),
    cleanliness: cleanliness ? String(cleanliness) : undefined,
    sleepSchedule: sleep ? String(sleep) : undefined,
    smoking: smoking ? String(smoking) : undefined,
    pets: pets ? String(pets) : undefined,
  };
}

/**
 * Builds a strictly host-safe R1 card object. Guaranteed never to include age, birthday, occupation, zodiac, or gender.
 */
export function buildHostSafeRenterCard(raw: any, matchScore?: number | null): HostSafeRenterCard {
  const { displayName, firstName, initials } = formatHostSafeName(raw);
  const pd = raw?.profile_data || raw?.profileData || raw?.profiles?.[0] || raw?.profile || {};
  const rawPhotos: string[] = [];
  if (typeof raw?.profile_picture === 'string' && raw.profile_picture) rawPhotos.push(raw.profile_picture);
  if (typeof raw?.avatar_url === 'string' && raw.avatar_url && !rawPhotos.includes(raw.avatar_url)) rawPhotos.push(raw.avatar_url);
  const listPhotos = Array.isArray(raw?.photos) ? raw.photos : Array.isArray(pd?.photos) ? pd.photos : [];
  for (const p of listPhotos) {
    const uri = typeof p === 'string' ? p : p?.url || p?.uri;
    if (uri && !rawPhotos.includes(uri)) rawPhotos.push(uri);
  }
  const hoods = Array.isArray(pd?.preferred_neighborhoods) ? pd.preferred_neighborhoods : Array.isArray(raw?.preferred_neighborhoods) ? raw.preferred_neighborhoods : [];
  const neighborhood = String(hoods[0] || pd?.neighborhood || raw?.neighborhood || raw?.city || 'NYC').trim();
  const budgetMin = Number(pd?.budget_min ?? raw?.budget_min ?? raw?.budgetMin ?? 0) || null;
  const budgetMax = Number(pd?.budget_max ?? raw?.budget_max ?? raw?.budgetMax ?? raw?.budget ?? 0) || null;
  const moveInLabel = cleanMoveIn(pd?.move_in_date ?? raw?.move_in_date ?? raw?.moveInDate);
  const bio = String(pd?.bio ?? raw?.bio ?? '').trim().slice(0, 220);
  const life = collectLifestyleTags({ ...raw, profile_data: pd });
  const score = typeof matchScore === 'number' && Number.isFinite(matchScore)
    ? Math.max(0, Math.min(100, Math.round(matchScore)))
    : null;

  return {
    id: String(raw?.id || raw?.user_id || ''),
    displayName,
    firstName,
    initials,
    photos: rawPhotos,
    neighborhood,
    budgetLabel: formatBudget(budgetMin, budgetMax),
    budgetMin,
    budgetMax,
    moveInLabel,
    bio,
    lifestyleTags: life.tags,
    matchScore: score,
    cleanliness: life.cleanliness,
    sleepSchedule: life.sleepSchedule,
    smoking: life.smoking,
    pets: life.pets,
  };
}

export interface HostSetupStep {
  id: 'photos' | 'rent_movein' | 'house_rules' | 'id_check' | 'area_spotlight' | 'payout';
  label: string;
  nextCta: string;
  completed: boolean;
  target: 'listing_photos' | 'listing_price' | 'listing_rules' | 'verification' | 'listing_spotlight' | 'settings';
}

export interface HostSetupChecklist {
  steps: HostSetupStep[];
  completedCount: number;
  totalSteps: number;
  nextStep: HostSetupStep | null;
}

/**
 * 6-step real-data host setup checklist (D3 spec):
 * Photos added · Rent and move-in set · House rules added · ID check · Area Spotlight note · Payout details
 */
export function computeHostSetupChecklist(user: any, listings: readonly any[]): HostSetupChecklist {
  const list = Array.isArray(listings) ? listings : [];
  const hasPhotos = list.some((l) => Array.isArray(l?.photos) && l.photos.length > 0);
  const hasRentAndMoveIn = list.some((l) => {
    const rent = Number(l?.rent ?? l?.price ?? 0);
    const hasMoveIn = Boolean(l?.available_from || l?.availableFrom || l?.move_in_date || l?.lease_term || l?.leaseTerm || rent > 0);
    return rent > 0 && hasMoveIn;
  });
  const hasHouseRules = list.some((l) => {
    const rules = l?.house_rules ?? l?.houseRules;
    if (Array.isArray(rules) && rules.length > 0) return true;
    if (typeof rules === 'string' && rules.trim().length > 0) return true;
    return typeof l?.description === 'string' && l.description.trim().length >= 20;
  });
  const hasIdCheck = Boolean(
    user?.verification?.government_id?.verified ||
    user?.identity_verified ||
    user?.id_verified
  );
  const hasAreaSpotlight = list.some((l) =>
    Boolean(
      (typeof l?.area_spotlight_note === 'string' && l.area_spotlight_note.trim()) ||
      (typeof l?.areaSpotlightNote === 'string' && l.areaSpotlightNote.trim()) ||
      (typeof l?.neighborhood_note === 'string' && l.neighborhood_note.trim()) ||
      (l?.area_spotlight && typeof l.area_spotlight === 'object' && Object.keys(l.area_spotlight).length > 0)
    )
  );
  const hasPayout = Boolean(
    user?.stripe_account_id ||
    user?.stripeAccountId ||
    user?.payout_enabled ||
    user?.payoutDetails
  );

  const steps: HostSetupStep[] = [
    { id: 'photos', label: 'Photos added', nextCta: 'Add listing photos', completed: hasPhotos, target: 'listing_photos' },
    { id: 'rent_movein', label: 'Rent and move-in set', nextCta: 'Set rent and move-in', completed: hasRentAndMoveIn, target: 'listing_price' },
    { id: 'house_rules', label: 'House rules added', nextCta: 'Add house rules', completed: hasHouseRules, target: 'listing_rules' },
    { id: 'id_check', label: 'ID check', nextCta: 'Add an ID check', completed: hasIdCheck, target: 'verification' },
    { id: 'area_spotlight', label: 'Area Spotlight note', nextCta: 'Add an Area Spotlight note', completed: hasAreaSpotlight, target: 'listing_spotlight' },
    { id: 'payout', label: 'Payout details', nextCta: 'Add payout details', completed: hasPayout, target: 'settings' },
  ];
  const completedCount = steps.filter((s) => s.completed).length;
  const nextStep = steps.find((s) => !s.completed) || null;
  return { steps, completedCount, totalSteps: steps.length, nextStep };
}

export type HostMessageFilter = 'all' | 'inquiries' | 'matches' | 'groups';

export function classifyHostMessageThread(conv: {
  matchType?: string | null;
  isInquiryThread?: boolean;
  isGroup?: boolean;
  groupId?: string | null;
  listingId?: string | null;
}): Exclude<HostMessageFilter, 'all'> {
  if (conv.isGroup || (conv.groupId && !conv.isInquiryThread && conv.matchType !== 'inquiry')) {
    return 'groups';
  }
  const mt = String(conv.matchType || '').toLowerCase();
  if (mt === 'mutual' || mt === 'match' || mt === 'super_interest') {
    return 'matches';
  }
  if (conv.isInquiryThread || mt === 'inquiry' || mt === 'cold' || conv.listingId) {
    return 'inquiries';
  }
  return 'matches';
}

export function filterHostMessages<T extends {
  matchType?: string | null;
  isInquiryThread?: boolean;
  isGroup?: boolean;
  groupId?: string | null;
  listingId?: string | null;
}>(conversations: readonly T[], filter: HostMessageFilter): T[] {
  if (filter === 'all') return [...conversations];
  return conversations.filter((c) => classifyHostMessageThread(c) === filter);
}

export function isRenterMutualLike(
  renterId: string,
  incomingLikeSenderIds: ReadonlySet<string>,
  matchedUserIds: ReadonlySet<string>,
): boolean {
  return incomingLikeSenderIds.has(renterId) || matchedUserIds.has(renterId);
}
