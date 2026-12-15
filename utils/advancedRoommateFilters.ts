/**
 * Elite advanced roommate filters: pets and schedule (Errol, Dec 15 2026). Shared by the phone filter sheet
 * (components/RoommateFilterSheet.tsx) and the web Roommates page (screens/web/WebRoommatesScreen.tsx).
 *
 * Data (public profile columns, lib/publicColumns.ts): pets ('no_pets' | 'has_dogs' | 'has_cats' | 'pet_friendly' | ...),
 * has_pets, pet_kinds (['dog', 'cat', ...]), sleep_schedule ('early_bird' | 'night_owl' | 'normal' | 'flexible'),
 * home_during_day, wfh, wfh_days. Allergy / service-animal flags are private and never used here.
 *
 * Rule: a filter hides someone only when their profile says they do not fit. Blank answers are kept (most profiles have not
 * answered every question, and hiding them would empty the deck), matching how the existing lifestyle filters behave.
 * Several choices = all of them must fit.
 */

export type PetFilterKey = 'no_pets' | 'has_pets' | 'no_dogs' | 'no_cats';
export type ScheduleFilterKey = 'early_bird' | 'night_owl' | 'home_during_day' | 'out_during_day';

export const PET_FILTER_OPTIONS: ReadonlyArray<{ key: PetFilterKey; label: string }> = [
  { key: 'no_pets', label: 'No pets' },
  { key: 'has_pets', label: 'Has a pet' },
  { key: 'no_dogs', label: 'No dogs' },
  { key: 'no_cats', label: 'No cats' },
];

export const SCHEDULE_FILTER_OPTIONS: ReadonlyArray<{ key: ScheduleFilterKey; label: string }> = [
  { key: 'early_bird', label: 'Early bird' },
  { key: 'night_owl', label: 'Night owl' },
  { key: 'home_during_day', label: 'Home during the day' },
  { key: 'out_during_day', label: 'Out during the day' },
];

export interface AdvancedFilterChoice { pets: PetFilterKey[]; schedule: ScheduleFilterKey[] }
export const NO_ADVANCED_FILTERS: AdvancedFilterChoice = { pets: [], schedule: [] };

export interface AdvancedFacts {
  hasDog: boolean;
  hasCat: boolean;
  hasAnyPet: boolean;
  /** true only when the profile says it has no pets */
  saysNoPets: boolean;
  sleep: string | null;
  homeDuringDay: boolean | null;
  worksFromHome: boolean;
}

/** Facts from a profile row (snake_case DB columns). Missing row = all unknown. */
export function advancedFactsOfProfile(profile: Record<string, any> | null | undefined): AdvancedFacts {
  const p = profile || {};
  const pets = String(p.pets ?? '').toLowerCase();
  const kinds: string[] = Array.isArray(p.pet_kinds) ? p.pet_kinds.map((k: any) => String(k).toLowerCase()) : [];
  const hasDog = kinds.includes('dog') || pets === 'has_dogs' || pets === 'has_dog';
  const hasCat = kinds.includes('cat') || pets === 'has_cats' || pets === 'has_cat';
  const hasAnyPet = hasDog || hasCat || kinds.length > 0 || p.has_pets === true || (pets.startsWith('has_') && pets !== 'has_none');
  const saysNoPets = !hasAnyPet && (pets === 'no_pets' || p.has_pets === false);
  const sleep = p.sleep_schedule ? String(p.sleep_schedule).toLowerCase() : null;
  const wfhDays = Number(p.wfh_days);
  return {
    hasDog, hasCat, hasAnyPet, saysNoPets, sleep,
    homeDuringDay: typeof p.home_during_day === 'boolean' ? p.home_during_day : null,
    worksFromHome: p.wfh === true || (Number.isFinite(wfhDays) && wfhDays >= 3),
  };
}

export function passesPetFilter(f: AdvancedFacts, key: PetFilterKey): boolean {
  switch (key) {
    case 'no_pets': return !f.hasAnyPet;
    case 'has_pets': return !f.saysNoPets;
    case 'no_dogs': return !f.hasDog;
    case 'no_cats': return !f.hasCat;
  }
}

export function passesScheduleFilter(f: AdvancedFacts, key: ScheduleFilterKey): boolean {
  switch (key) {
    case 'early_bird': return f.sleep !== 'night_owl';
    case 'night_owl': return f.sleep !== 'early_bird';
    case 'home_during_day': return f.homeDuringDay !== false;
    case 'out_during_day': return f.homeDuringDay !== true && !f.worksFromHome;
  }
}

export function passesAdvancedFilters(profile: Record<string, any> | null | undefined, choice: AdvancedFilterChoice | null | undefined): boolean {
  if (!choice || (choice.pets.length === 0 && choice.schedule.length === 0)) return true;
  const f = advancedFactsOfProfile(profile);
  return choice.pets.every((k) => passesPetFilter(f, k)) && choice.schedule.every((k) => passesScheduleFilter(f, k));
}

export function advancedFilterCount(choice: AdvancedFilterChoice | null | undefined): number {
  return choice ? choice.pets.length + choice.schedule.length : 0;
}

export function advancedFilterLabels(choice: AdvancedFilterChoice | null | undefined): string[] {
  if (!choice) return [];
  const pet = new Map(PET_FILTER_OPTIONS.map((o) => [o.key, o.label]));
  const sch = new Map(SCHEDULE_FILTER_OPTIONS.map((o) => [o.key, o.label]));
  return [...choice.pets.map((k) => pet.get(k) || k), ...choice.schedule.map((k) => sch.get(k) || k)];
}

/** Opposite choices cancel out (e.g. "No pets" + "Has a pet"): picking one removes the other. */
const OPPOSITE: Record<string, string> = { no_pets: 'has_pets', has_pets: 'no_pets', early_bird: 'night_owl', night_owl: 'early_bird', home_during_day: 'out_during_day', out_during_day: 'home_during_day' };
export function toggleAdvanced<K extends string>(list: K[], key: K): K[] {
  if (list.includes(key)) return list.filter((k) => k !== key);
  const opp = OPPOSITE[key];
  return [...list.filter((k) => k !== opp), key];
}
