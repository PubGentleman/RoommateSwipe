/** Pets matching (CTO-56) + DB draft reconcile (Dec 14 2026): drafts 160/162 are LIVE, drafts 170-172 are not applied. */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import {
  petFactsFromRow, petFieldsToSave, normalizePetPolicy, listingPetCheck, groupPetCheck, hasPet, SERVICE_ANIMAL_NOTE,
} from '../supabase/functions/_shared/matching/pets';

const draft = (n: string) => fs.readFileSync('supabase/drafts/fixes/' + n, 'utf8').replace(/--.*$/gm, '');

describe('pets module', () => {
  it('reads the one service-animal column (draft 160 has_service_animal), old service_animal name still understood', () => {
    expect(petFactsFromRow({ has_service_animal: true }).service).toBe(true);
    expect(petFactsFromRow({ service_animal: true }).service).toBe(true);
    expect(petFieldsToSave({ service: true })).toMatchObject({ has_service_animal: true });
    expect(petFieldsToSave({ service: true })).not.toHaveProperty('service_animal');
  });
  it('a service animal is never a pet and never blocks a listing', () => {
    const f = petFactsFromRow({ has_pets: false, pet_kinds: [], has_service_animal: true });
    expect(hasPet(f)).toBe(false);
    const c = listingPetCheck(f, 'no_pets');
    expect(c.status).toBe('na');
    expect(c.notes).toContain(SERVICE_ANIMAL_NOTE);
  });
  it('old pets values map without inventing answers', () => {
    expect(petFactsFromRow({ pets: 'has_dogs' }).kinds).toEqual(['dog']);
    expect(hasPet(petFactsFromRow({ pets: 'no_pets' }))).toBe(false);
  });
  it('policy: no_pets + Pet-friendly amenity is unknown; nothing stated + Pet-friendly is allowed', () => {
    expect(normalizePetPolicy('no_pets')).toBe('none');
    expect(normalizePetPolicy('no_pets', ['Pet-friendly'])).toBeUndefined();
    expect(normalizePetPolicy(null, ['Pet friendly'])).toBe('allowed');
    expect(normalizePetPolicy(null, ['No pets'])).toBeUndefined();
  });
  it('dog owner vs cats-only is blocked; allergy vs pets living in the home is a conflict', () => {
    const dog = petFactsFromRow({ has_pets: true, pet_kinds: ['dog'] });
    expect(listingPetCheck(dog, 'cats_only').status).toBe('blocked');
    const allergic = petFactsFromRow({ has_pets: false, pet_kinds: [], pet_allergy: true });
    expect(listingPetCheck(allergic, 'all_pets', { kinds: ['cat'] }).status).toBe('allergy_conflict');
    expect(groupPetCheck([dog, allergic]).conflict).toBe(true);
  });
});

describe('DB drafts reconciled (160/162 live vs 170-172)', () => {
  it('170 does not add a second service-animal column and backfills has_other', () => {
    const d = draft('170_pets_profile_fields.sql');
    expect(d).not.toMatch(/add column if not exists service_animal/);
    expect(d).not.toMatch(/\bservice_animal\b/);
    expect(d).toMatch(/'has_other'/);
    expect(draft('170_pets_profile_fields.rollback.sql')).not.toMatch(/service_animal/);
  });
  it('172 reads has_service_animal, still returns service_animal for the app', () => {
    const d = draft('172_roommate_pet_flags.sql');
    expect(d).toMatch(/p\.has_service_animal as service_animal/);
    expect(d).not.toMatch(/p\.service_animal/);
  });
  it('171 rollback never restores the no_pets default that live draft 162 dropped', () => {
    expect(draft('171_listing_pet_policy.rollback.sql')).not.toMatch(/set default/i);
    expect(draft('162_listing_pet_policy_no_silent_default.rollback.sql')).toMatch(/set default 'no_pets'/i);
  });
  it('app code no longer selects or writes a profiles.service_animal column', () => {
    expect(fs.readFileSync('services/profileService.ts', 'utf8')).not.toMatch(/'service_animal'/);
    expect(fs.readFileSync('supabase/functions/match-groups-to-listings/index.ts', 'utf8')).not.toMatch(/[ ,]service_animal[ ,]/);
  });
});
