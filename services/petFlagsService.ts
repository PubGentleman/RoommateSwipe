import { supabase } from '../lib/supabase';

export type PetFlags = { pet_allergy?: boolean | null; service_animal?: boolean | null };

/**
 * Pet allergy and service/support-animal flags of other renters (draft 172 RPC, renter -> renter only; hosts get nothing).
 * They are private columns, so the deck cannot read them from the profiles table. Fails soft (empty map): the pet check then
 * simply runs without the allergy, which is how it behaved before.
 */
export async function fetchPetFlags(candidateIds: string[]): Promise<Map<string, PetFlags>> {
  const out = new Map<string, PetFlags>();
  if (!candidateIds.length) return out;
  try {
    const { data, error } = await supabase.rpc('roommate_pet_flags', { p_candidate_ids: candidateIds.slice(0, 300) });
    if (error || !Array.isArray(data)) return out;
    for (const r of data as any[]) out.set(String(r.user_id), { pet_allergy: r.pet_allergy ?? null, service_animal: r.service_animal ?? null });
  } catch { /* neutral */ }
  return out;
}
