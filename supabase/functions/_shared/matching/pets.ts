/**
 * Pets in matching (Dec 7 2026, Errol's approval 11:37 PM ET: pets are a dealbreaker-level factor everywhere).
 *
 * Pure and deterministic: no imports, no network, no AI. The same file runs on the web, on the phone and in the edge
 * functions (Deno), so every surface gives the same answer.
 *
 * Four separate facts per person (profiles.has_pets / pet_kinds / pets_okay / pet_allergy / service_animal) and one policy
 * per listing (listings.pet_policy, plus listings.home_pet_kinds for pets that live in the home):
 *   (a) has pets: dog, cat or other
 *   (b) okay living with pets: yes / no / depends
 *   (c) pet allergy: yes / no
 *   (d) service or emotional support animal: a SEPARATE flag. It is never a pet for any rule here: it never triggers a pet
 *       conflict with a host, listing or apartment, and between roommates it is information only (never a dealbreaker).
 *
 * Legacy values (profiles.pets: 'has_dogs', 'have_pets', 'open_to_pets', 'no_pets', 'pet_friendly', web 'ok'/'none', ...) are
 * still read when the new fields are empty, exactly as the old scorer read them, but a legacy-only answer is "soft": it keeps
 * the old score effect and NEVER triggers the hard "Pet conflict" cap. Only answers given in the new fields do. Nothing is
 * invented: the person is asked to confirm on their next profile edit (profiles.pets_needs_review).
 */

export type PetKind = 'dog' | 'cat' | 'other';
export type PetsOkay = 'yes' | 'no' | 'depends';
/** Canonical listing pet policy. DB values: all_pets/allowed -> 'allowed', cats_and_dogs -> 'cats_and_dogs', no_pets/none -> 'none'. */
export type PetPolicy = 'allowed' | 'cats_and_dogs' | 'cats_only' | 'dogs_only' | 'none';

export interface PetFacts {
  /** true / false when the person said so, undefined when unknown. */
  has?: boolean;
  /** Kinds of pets they have. [] with has === true means "has a pet, kind not given". */
  kinds: PetKind[];
  okay?: PetsOkay;
  /** 'explicit' = chosen in the new fields; 'legacy' = inferred from the old single `pets` text (soft, never a hard conflict). */
  okaySource?: 'explicit' | 'legacy';
  /** true / false when the person said so, undefined when unknown. */
  allergy?: boolean;
  /** Service or emotional support animal. Information only; never counted as a pet. */
  service?: boolean;
  /** True when this person still needs to confirm their pet answers (legacy ambiguous). */
  needsReview?: boolean;
}

/** Score ceiling when a hard pet conflict exists (below the deck minimum of 40, so such a pair never shows up in a deck). */
export const PET_CONFLICT_CAP = 35;
export const PET_CONFLICT_LABEL = 'Pet conflict';
export const PET_CONFLICT_GROUP_LABEL = 'Pet conflict in group';
export const SERVICE_ANIMAL_NOTE = "Service and support animals aren't pets under housing law.";

const s = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : undefined);

function kindsFrom(v: unknown): PetKind[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = new Set<PetKind>();
  for (const x of v) {
    const k = s(x);
    if (k === 'dog' || k === 'dogs') out.add('dog');
    else if (k === 'cat' || k === 'cats') out.add('cat');
    else if (k === 'other' || k === 'bird' || k === 'fish' || k === 'reptile' || k === 'small_animal') out.add('other');
  }
  return [...out];
}

function okayFrom(v: unknown): PetsOkay | undefined {
  const k = s(v);
  return k === 'yes' || k === 'no' || k === 'depends' ? k : undefined;
}

function boolFrom(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}

/** What the old single `pets` text (and the old pet_type) said. Never read as an explicit answer. */
export function legacyPets(raw: unknown, petType?: unknown): { has?: boolean; kinds: PetKind[]; okay?: PetsOkay } {
  if (typeof raw === 'boolean') return { has: raw, kinds: [] };
  const v = s(raw);
  const pt = s(petType);
  const ptKinds: PetKind[] = pt === 'cat' ? ['cat'] : pt === 'dog' ? ['dog'] : pt === 'other' ? ['other'] : [];
  switch (v) {
    case 'has_dogs': return { has: true, kinds: ['dog'], okay: 'yes' };
    case 'has_cats': return { has: true, kinds: ['cat'], okay: 'yes' };
    case 'has_both': return { has: true, kinds: ['dog', 'cat'], okay: 'yes' };
    case 'have_pets': case 'has_pets': case 'have': case 'yes': return { has: true, kinds: ptKinds, okay: 'yes' };
    case 'open_to_pets': case 'ok_with_pets': case 'pet_friendly': case 'open': case 'ok': return { kinds: [], okay: 'yes' };
    case 'no_pets': return { has: false, kinds: [], okay: 'no' };
    default:
      if (ptKinds.length) return { has: true, kinds: ptKinds };
      return { kinds: [] };
  }
}

/**
 * Pet facts from a DB profile row (snake_case) or any object carrying the same keys. New fields win per field; the legacy
 * `pets` text only fills what the new fields leave empty.
 */
export function petFactsFromRow(row: Record<string, any> | null | undefined, opts?: { ignoreLegacy?: boolean }): PetFacts {
  const r = row ?? {};
  const leg = opts?.ignoreLegacy ? { kinds: [] as PetKind[] } as ReturnType<typeof legacyPets> : legacyPets(r.pets, r.pet_type ?? r.petType);
  const newKinds = kindsFrom(r.pet_kinds ?? r.petKinds);
  const newHas = boolFrom(r.has_pets ?? r.hasPets);
  const newOkay = okayFrom(r.pets_okay ?? r.petsOkay);
  const has = newHas ?? (newKinds && newKinds.length ? true : undefined) ?? leg.has;
  const kinds = newKinds && (newKinds.length || newHas !== undefined) ? newKinds : leg.kinds;
  const okay = newOkay ?? leg.okay;
  const facts: PetFacts = {
    has,
    kinds: has === false ? [] : kinds,
    okay,
    okaySource: newOkay ? 'explicit' : okay ? 'legacy' : undefined,
    allergy: boolFrom(r.pet_allergy ?? r.petAllergy),
    service: boolFrom(r.has_service_animal ?? r.service_animal ?? r.serviceAnimal),
    needsReview: r.pets_needs_review === true || r.petsNeedsReview === true,
  };
  return facts;
}

/** A person (user + profile rows) -> facts, e.g. a deck row `{...userRow, profile: {...}}` or a bare profile row. */
export function hasAnyPetAnswer(f: PetFacts): boolean {
  return f.has !== undefined || f.okay !== undefined || f.allergy !== undefined;
}

/** "Has a pet" for any rule here. A service/support animal is NOT a pet. */
export function hasPet(f: PetFacts): boolean {
  return f.has === true;
}

/** Not comfortable living with someone's pets: allergic, or not okay. `hard` = given in the new fields (not inferred from legacy text). */
export function petsBlockedBy(f: PetFacts): { blocked: boolean; hard: boolean; allergy: boolean } {
  const allergy = f.allergy === true;
  const no = f.okay === 'no';
  return { blocked: allergy || no, hard: allergy || (no && f.okaySource === 'explicit'), allergy };
}

export interface RoommatePetCheck {
  /** One has a pet and the other is allergic or not okay with pets. */
  conflict: boolean;
  /** A conflict that caps the score (new-field answers); false for a legacy-only conflict (old score effect only). */
  hard: boolean;
  /** 'Pet conflict' when there is a conflict. */
  label?: string;
  /** One short factual line, never naming anyone. */
  detail?: string;
  /** Information only (allergy listed, service/support animal). Never a dealbreaker. */
  notes: string[];
  /** Either side said "depends" while the other has a pet. */
  depends: boolean;
}

/** Roommate to roommate. Symmetric. */
export function roommatePetCheck(a: PetFacts, b: PetFacts): RoommatePetCheck {
  const notes: string[] = [];
  let conflict = false, hard = false, depends = false;
  for (const [owner, other] of [[a, b], [b, a]] as const) {
    if (!hasPet(owner)) continue;
    const blk = petsBlockedBy(other);
    if (blk.blocked) { conflict = true; hard = hard || blk.hard; }
    else if (other.okay === 'depends') depends = true;
  }
  if (a.allergy === true || b.allergy === true) notes.push('A pet allergy is listed');
  if (a.service === true || b.service === true) notes.push('A service or support animal lives with one of you (information only)');
  const detail = conflict ? 'One of you has a pet, the other has a pet allergy or is not okay living with pets' : undefined;
  return { conflict, hard, label: conflict ? PET_CONFLICT_LABEL : undefined, detail, notes, depends };
}

/** Group: any member's pet must work with every member. Never names anyone. */
export function groupPetCheck(members: PetFacts[]): { conflict: boolean; hard: boolean; label?: string } {
  let conflict = false, hard = false;
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
    const c = roommatePetCheck(members[i], members[j]);
    if (c.conflict) { conflict = true; hard = hard || c.hard; }
  }
  return { conflict, hard, label: conflict ? PET_CONFLICT_GROUP_LABEL : undefined };
}

// ---------------------------------------------------------------------------------------------------------------------
// Listing / host side
// ---------------------------------------------------------------------------------------------------------------------

const amenityPetFriendly = (amenities?: unknown): boolean =>
  Array.isArray(amenities) && amenities.some((a) => /pet/i.test(String(a)) && !/no.?pet/i.test(String(a)));

/**
 * listings.pet_policy (+ amenities) -> canonical policy, or undefined when the host did not say.
 * 'no_pets' next to a "Pet friendly" amenity is a contradiction (the old form defaulted to no_pets): unknown, not "none".
 */
export function normalizePetPolicy(policy: unknown, amenities?: unknown): PetPolicy | undefined {
  const p = s(policy);
  const friendly = amenityPetFriendly(amenities);
  switch (p) {
    case 'all_pets': case 'allowed': case 'pets_allowed': return 'allowed';
    case 'cats_and_dogs': return 'cats_and_dogs';
    case 'cats_only': return 'cats_only';
    case 'dogs_only': return 'dogs_only';
    case 'no_pets': case 'none': return friendly ? undefined : 'none';
    default: return friendly ? 'allowed' : undefined;
  }
}

/** DB value to write for a canonical policy (keeps the existing CHECK values, so old phone builds still read them). */
export function petPolicyToDb(p: PetPolicy | null | undefined): string | null {
  if (!p) return null;
  return p === 'allowed' ? 'all_pets' : p === 'none' ? 'no_pets' : p;
}

export const PET_POLICY_LABEL: Record<PetPolicy, string> = {
  allowed: 'Pets allowed', cats_and_dogs: 'Cats and dogs allowed', cats_only: 'Cats only', dogs_only: 'Dogs only', none: 'No pets',
};

/** Pets that live in the home (host or existing roommates): listings.home_pet_kinds, or existing_roommates.pets = true. */
export interface HomePets { kinds?: PetKind[] | null; anyKnown?: boolean }

export type ListingPetStatus = 'ok' | 'blocked' | 'allergy_conflict' | 'unknown' | 'na';
export interface ListingPetCheck {
  status: ListingPetStatus;
  /** Short text for the card ("Not a fit, no pets allowed"). */
  text?: string;
  /** Extra information, e.g. the service-animal note. */
  notes: string[];
}

/**
 * Renter (or one group member) against a listing / host. Service and support animals are NEVER counted: `renter.service`
 * adds the note and nothing else. The renter's allergy is only ever compared on this device; hosts never see it.
 */
export function listingPetCheck(renter: PetFacts, policyRaw: unknown, home?: HomePets | null, amenities?: unknown): ListingPetCheck {
  const policy = normalizePetPolicy(policyRaw, amenities);
  const notes: string[] = renter.service === true ? [SERVICE_ANIMAL_NOTE] : [];
  const homeHasPets = !!(home && ((home.kinds && home.kinds.length > 0) || home.anyKnown === true));

  // 1. The renter's own pet against the policy.
  if (hasPet(renter)) {
    const k = renter.kinds;
    if (policy === 'none') return { status: 'blocked', text: 'Not a fit, no pets allowed', notes };
    if (policy === 'cats_only') {
      if (k.includes('dog') || k.includes('other')) return { status: 'blocked', text: k.includes('dog') ? 'Not a fit, cats only (no dogs)' : 'Not a fit, cats only', notes };
      if (!k.length) return { status: 'unknown', text: 'Cats only, check your pet', notes };
    }
    if (policy === 'dogs_only') {
      if (k.includes('cat') || k.includes('other')) return { status: 'blocked', text: k.includes('cat') ? 'Not a fit, dogs only (no cats)' : 'Not a fit, dogs only', notes };
      if (!k.length) return { status: 'unknown', text: 'Dogs only, check your pet', notes };
    }
    if (policy === 'cats_and_dogs' && k.includes('other')) return { status: 'unknown', text: 'Cats and dogs only, ask about other pets', notes };
    if (policy === undefined) return { status: 'unknown', text: 'Pet policy not listed', notes };
  }

  // 2. The renter's allergy / "not okay with pets" against pets that live in the home.
  const blk = petsBlockedBy(renter);
  if (blk.blocked && homeHasPets) {
    return { status: 'allergy_conflict', text: blk.allergy ? 'Pets live in this home and you listed a pet allergy' : 'Pets live in this home and you prefer no pets', notes };
  }

  if (hasPet(renter)) return { status: 'ok', text: 'Pets OK', notes };
  if (blk.blocked && policy && policy !== 'none') notes.push('Pets are allowed in this building');
  return { status: 'na', notes };
}

/** One group: every member's pet must work with the listing, and every member's allergy/preference with pets in the home. */
export function groupListingPetCheck(members: PetFacts[], policyRaw: unknown, home?: HomePets | null, amenities?: unknown): { conflict: boolean; label?: string } {
  const g = groupPetCheck(members);
  let conflict = g.hard;
  for (const m of members) {
    const c = listingPetCheck(m, policyRaw, home, amenities);
    if (c.status === 'blocked' || c.status === 'allergy_conflict') conflict = true;
  }
  return { conflict, label: conflict ? PET_CONFLICT_GROUP_LABEL : undefined };
}

/** Canonical new-field values to write, plus the matching old `pets` text (only when it is unambiguous), for old app builds. */
export function petFieldsToSave(f: { has?: boolean | null; kinds?: PetKind[]; okay?: PetsOkay | null; allergy?: boolean | null; service?: boolean | null }): Record<string, any> {
  const out: Record<string, any> = { pets_needs_review: false };
  if (f.has !== undefined) { out.has_pets = f.has; out.pet_kinds = f.has ? (f.kinds ?? []) : []; }
  if (f.okay !== undefined) out.pets_okay = f.okay;
  if (f.allergy !== undefined) out.pet_allergy = f.allergy;
  if (f.service !== undefined) out.has_service_animal = f.service; // draft 160 column (one service-animal column)
  // Old builds read `pets`; write it only when the answer maps cleanly.
  if (f.has === true) out.pets = 'have_pets';
  else if (f.has === false && f.okay === 'no') out.pets = 'no_pets';
  else if (f.has === false && f.okay === 'yes') out.pets = 'open_to_pets';
  return out;
}

/** Old-style flat fields for code that predates PetFacts (ranker features, dealbreakers, Pi payload). Allergy is NOT folded in. */
export function petsDerived(f: PetFacts): { petsOwn?: boolean; petsAccept?: boolean; petType?: string } {
  return {
    petsOwn: f.has,
    petsAccept: f.okay === 'yes' ? true : f.okay === 'no' ? false : undefined,
    petType: f.kinds.length === 1 ? f.kinds[0] : undefined,
  };
}

/** PetFacts of a MatchProfile; profiles built by hand (tests, older callers) only carry the flat petsOwn / petsAccept / petType. */
export function petFactsOfProfile(p: { pets?: PetFacts; petsOwn?: boolean; petsAccept?: boolean; petType?: string }): PetFacts {
  if (p.pets) return p.pets;
  const kinds: PetKind[] = p.petType === 'cat' ? ['cat'] : p.petType === 'dog' ? ['dog'] : p.petType === 'other' ? ['other'] : [];
  const okay: PetsOkay | undefined = p.petsAccept === true ? 'yes' : p.petsAccept === false ? 'no' : undefined;
  return { has: p.petsOwn, kinds: p.petsOwn === false ? [] : kinds, okay, okaySource: okay ? 'legacy' : undefined };
}

/** "Pet friendly" chip / filter: true when the listing allows some pets, false when it says none, null when it doesn't say. */
export function listingAllowsPets(policyRaw: unknown, amenities?: unknown): boolean | null {
  const p = normalizePetPolicy(policyRaw, amenities);
  if (!p) return null;
  return p !== 'none';
}
