/**
 * Whole-apartment preferences (web and phone). Used as the onboarding wizard (`stepped`) and as the Apartment
 * preferences page. Every answer is optional except budget and move-in in the wizard; nothing is pre-filled with a
 * default (no silent "1 bedroom"). Never asks about gender, religion, race, age or any other protected trait.
 * Commute reuses the private renter_commute_prefs row (owner-only, TransitInputs).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, Pressable } from 'react-native';
import { Chip, Btn, Label, Hint, type Palette } from './ui';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { updateProfile } from '../../services/profileService';
import { TransitInputs, useCommuteDraft } from '../TransitInputs';
import { normTrains } from '../../supabase/functions/_shared/matching/transit';
import { resetMyTransitCache } from '../../hooks/useMyTransit';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
import { getNeighborhoodsByBorough } from '../../constants/neighborhoods';
import { LEASE_CHOICES, MUST_HAVES, petsChoiceFrom, petsValueFor, petTypeFor, areaKey, type PetsChoice } from '../../utils/wholeApartment';

const BEDROOMS = [{ v: 0, l: 'Studio' }, { v: 1, l: '1' }, { v: 2, l: '2' }, { v: 3, l: '3' }, { v: 4, l: '4+' }];
const BATHS = [{ v: 1, l: '1' }, { v: 2, l: '2' }, { v: 3, l: '3+' }];
const HOUSEHOLD = [{ v: 1, l: 'Just me' }, { v: 2, l: '2' }, { v: 3, l: '3' }, { v: 4, l: '4' }, { v: 5, l: '5' }, { v: 6, l: '6+' }];
const STEPS = ['Budget and move-in', 'Size', 'Where', 'Pets and lease', 'Must-haves'];

export interface WholePrefsDraft {
  budgetMin: string; budgetMax: string; moveIn: string; bedrooms: number | null; baths: number | null; household: number | null;
  areas: string[]; pets: PetsChoice; serviceAnimal: boolean; lease: string | null; mustHaves: string[]; trains: string[];
}

/** Profile columns to save. Exported for tests: unanswered stays null, nothing protected is written. */
export function wholePrefsToProfile(d: WholePrefsDraft): Record<string, any> {
  const min = parseInt(d.budgetMin, 10); const max = parseInt(d.budgetMax, 10);
  const pets = petsValueFor(d.pets);
  return {
    budget_min: Number.isFinite(min) && min > 0 ? min : null,
    budget_max: Number.isFinite(max) && max > 0 ? max : null,
    move_in_date: /^\d{4}-\d{2}-\d{2}$/.test(d.moveIn) ? d.moveIn : null,
    desired_bedrooms: d.bedrooms,
    desired_bathrooms: d.baths,
    household_size: d.household,
    preferred_neighborhoods: d.areas,
    // Pets: only written when they answered, so an old answer is never wiped or turned into a made-up fact.
    ...(pets ? { pets, pet_type: petTypeFor(d.pets) } : {}),
    has_service_animal: d.serviceAnimal,
    lease_duration: d.lease,
    amenity_must_haves: d.mustHaves,
    preferred_trains: d.trains,
    listing_type_preference: 'entire_apartment',
    apartment_prefs_complete: !!(max > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.moveIn) && d.bedrooms != null && d.household != null),
  };
}

export function draftFromProfile(p: any): WholePrefsDraft {
  return {
    budgetMin: p?.budget_min ? String(p.budget_min) : '',
    budgetMax: p?.budget_max ? String(p.budget_max) : '',
    moveIn: typeof p?.move_in_date === 'string' ? p.move_in_date.slice(0, 10) : '',
    bedrooms: typeof p?.desired_bedrooms === 'number' ? p.desired_bedrooms : null,
    baths: typeof p?.desired_bathrooms === 'number' ? p.desired_bathrooms : null,
    household: typeof p?.household_size === 'number' ? p.household_size : null,
    areas: Array.isArray(p?.preferred_neighborhoods) ? p.preferred_neighborhoods.filter((x: any) => typeof x === 'string') : [],
    pets: petsChoiceFrom(p?.pets, p?.pet_type),
    serviceAnimal: p?.has_service_animal === true,
    lease: LEASE_CHOICES.some((l) => l.key === p?.lease_duration) ? p.lease_duration : p?.lease_duration === '1_year' ? '12_months' : null,
    mustHaves: Array.isArray(p?.amenity_must_haves) ? p.amenity_must_haves.filter((k: any) => MUST_HAVES.some((m) => m.key === k)) : [],
    trains: normTrains(p?.preferred_trains),
  };
}

export function validateWholePrefs(d: WholePrefsDraft, requireCore: boolean): string | null {
  const min = parseInt(d.budgetMin, 10); const max = parseInt(d.budgetMax, 10);
  if (d.budgetMin && !(min > 0)) return 'Enter the lowest rent as a number, like 2500.';
  if (d.budgetMax && !(max > 0)) return 'Enter your max rent as a number, like 3500.';
  if (min > 0 && max > 0 && min > max) return 'Your lowest rent is higher than your max.';
  if (d.moveIn && !/^\d{4}-\d{2}-\d{2}$/.test(d.moveIn)) return 'Write the move-in date as YYYY-MM-DD, like 2027-02-01.';
  if (d.moveIn && isNaN(Date.parse(d.moveIn))) return 'That move-in date is not a real date.';
  if (requireCore && !(max > 0)) return 'Add your max total rent.';
  if (requireCore && !d.moveIn) return 'Add your move-in date.';
  return null;
}

export default function WholeApartmentPrefsForm({ userId, p, stepped = false, secondarySave = false, onSaved, onSkip }: {
  userId: string; p: Palette; stepped?: boolean; secondarySave?: boolean; onSaved: () => void; onSkip?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [d, setD] = useState<WholePrefsDraft>(draftFromProfile(null));
  const [custom, setCustom] = useState('');
  const commute = useCommuteDraft();
  const set = (patch: Partial<WholePrefsDraft>) => setD((x) => ({ ...x, ...patch }));

  useEffect(() => {
    fetchMyProfileRow().then((r: any) => setD(draftFromProfile(r?.data ?? null))).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const togglePet = (k: keyof PetsChoice) => {
    const next = { ...d.pets, [k]: !d.pets[k] };
    if (k === 'none' && next.none) { next.dog = false; next.cat = false; next.other = false; }
    if (k !== 'none' && next[k]) next.none = false;
    set({ pets: next });
  };
  const toggleArea = (label: string) => {
    const has = d.areas.some((a) => areaKey(a) === areaKey(label));
    if (has) set({ areas: d.areas.filter((a) => areaKey(a) !== areaKey(label)) });
    else if (d.areas.length >= 8) setError('Pick up to 8 areas.');
    else { setError(null); set({ areas: [...d.areas, label] }); }
  };

  const save = async () => {
    const v = validateWholePrefs(d, stepped);
    if (v) { setError(v); return; }
    setSaving(true); setError(null);
    try {
      await updateProfile(userId, wholePrefsToProfile(d) as any);
      const err = await commute.saveCommute();
      resetMyTransitCache(); resetMyApartmentFitCache();
      if (err) { setError(err); return; }
      onSaved();
    } catch (e: any) { setError(e?.message || 'Could not save.'); }
    finally { setSaving(false); }
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 24 }} color={p.primary} />;
  const show = (i: number) => !stepped || step === i;
  const input = { borderWidth: 1, borderColor: p.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: p.ink, fontSize: 15, backgroundColor: p.card } as any;
  const nbhd = Array.from(getNeighborhoodsByBorough('New York').entries());
  const card = { backgroundColor: p.card, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 16, gap: 14 } as any;

  return (
    <View style={{ gap: 16 }}>
      {stepped ? (
        <View style={{ gap: 6 }}>
          <Hint p={p}>Step {step + 1} of {STEPS.length}</Hint>
          <Text style={{ color: p.ink, fontSize: 22, fontWeight: '800' }}>{STEPS[step]}</Text>
          <View style={{ height: 6, borderRadius: 6, backgroundColor: p.line, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${((step + 1) / STEPS.length) * 100}%`, backgroundColor: p.primary }} />
          </View>
        </View>
      ) : null}

      {show(0) ? (
        <View style={card}>
          <Label p={p}>Total monthly rent for the whole apartment</Label>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1, gap: 4 }}><Hint p={p}>Lowest (optional)</Hint>
              <TextInput style={input} value={d.budgetMin} onChangeText={(v) => set({ budgetMin: v.replace(/[^0-9]/g, '') })} keyboardType="numeric" placeholder="2500" placeholderTextColor={p.muted} accessibilityLabel="Lowest rent" testID="wp-budget-min" /></View>
            <View style={{ flex: 1, gap: 4 }}><Hint p={p}>Max</Hint>
              <TextInput style={input} value={d.budgetMax} onChangeText={(v) => set({ budgetMax: v.replace(/[^0-9]/g, '') })} keyboardType="numeric" placeholder="3500" placeholderTextColor={p.muted} accessibilityLabel="Max rent" testID="wp-budget-max" /></View>
          </View>
          <Label p={p}>Move-in date</Label>
          <TextInput style={input} value={d.moveIn} onChangeText={(v) => set({ moveIn: v.replace(/[^0-9-]/g, '').slice(0, 10) })} placeholder="YYYY-MM-DD" placeholderTextColor={p.muted} accessibilityLabel="Move-in date" testID="wp-move-in" />
        </View>
      ) : null}

      {show(1) ? (
        <View style={card}>
          <Label p={p}>Bedrooms you need</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {BEDROOMS.map((b) => <Chip key={b.v} p={p} label={b.l} on={d.bedrooms === b.v} onPress={() => set({ bedrooms: d.bedrooms === b.v ? null : b.v })} testID={`wp-bed-${b.v}`} />)}
          </View>
          <Label p={p}>Bathrooms you need</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {BATHS.map((b) => <Chip key={b.v} p={p} label={b.l} on={d.baths === b.v} onPress={() => set({ baths: d.baths === b.v ? null : b.v })} testID={`wp-bath-${b.v}`} />)}
          </View>
          <Label p={p}>People moving in (including you)</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {HOUSEHOLD.map((h) => <Chip key={h.v} p={p} label={h.l} on={d.household === h.v} onPress={() => set({ household: d.household === h.v ? null : h.v })} testID={`wp-household-${h.v}`} />)}
          </View>
          <Hint p={p}>Only you can see these. You choose later whether to share household size with a host.</Hint>
        </View>
      ) : null}

      {show(2) ? (
        <View style={card}>
          <Label p={p}>Areas you'd like (optional)</Label>
          {nbhd.map(([borough, list]) => (
            <View key={borough} style={{ gap: 6 }}>
              <Hint p={p}>{borough}</Hint>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {list.map((n) => <Chip key={n.id} p={p} label={n.label} on={d.areas.some((a) => areaKey(a) === areaKey(n.label))} onPress={() => toggleArea(n.label)} />)}
              </View>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput style={[input, { flex: 1 }]} value={custom} onChangeText={setCustom} placeholder="Another neighborhood" placeholderTextColor={p.muted} accessibilityLabel="Another neighborhood" />
            <Btn p={p} kind="outline" label="Add" onPress={() => { const v = custom.trim(); if (v) { toggleArea(v); setCustom(''); } }} disabled={!custom.trim()} />
          </View>
          {d.areas.filter((a) => !nbhd.some(([, list]) => list.some((n) => areaKey(n.label) === areaKey(a)))).map((a) => (
            <Pressable key={a} onPress={() => toggleArea(a)} accessibilityRole="button" accessibilityLabel={`Remove ${a}`}><Text style={{ color: p.ink2 }}>{a} ✕</Text></Pressable>
          ))}
          <Label p={p}>Commute (optional)</Label>
          <TransitInputs lines={d.trains} onLines={(trains) => set({ trains })} draft={commute}
            theme={{ ink: p.ink, ink2: p.ink2, line: p.line, primary: p.primary, primaryLight: p.primaryLight, bg: p.card }} />
        </View>
      ) : null}

      {show(3) ? (
        <View style={card}>
          <Label p={p}>Pets you have</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip p={p} label="Dog" on={d.pets.dog} onPress={() => togglePet('dog')} testID="wp-pet-dog" />
            <Chip p={p} label="Cat" on={d.pets.cat} onPress={() => togglePet('cat')} testID="wp-pet-cat" />
            <Chip p={p} label="Other pet" on={d.pets.other} onPress={() => togglePet('other')} testID="wp-pet-other" />
            <Chip p={p} label="No pets" on={d.pets.none} onPress={() => togglePet('none')} testID="wp-pet-none" />
          </View>
          <Chip p={p} label={`${d.serviceAnimal ? '✓ ' : ''}I have a service or support animal`} on={d.serviceAnimal} onPress={() => set({ serviceAnimal: !d.serviceAnimal })} testID="wp-service-animal" />
          <Hint p={p}>Service and support animals are not pets. This is private, is never used to rank or filter you, and is never shown to hosts.</Hint>
          <Label p={p}>Lease length</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {LEASE_CHOICES.map((l) => <Chip key={l.key} p={p} label={l.label} on={d.lease === l.key} onPress={() => set({ lease: d.lease === l.key ? null : l.key })} testID={`wp-lease-${l.key}`} />)}
          </View>
        </View>
      ) : null}

      {show(4) ? (
        <View style={card}>
          <Label p={p}>Must-haves (optional)</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {MUST_HAVES.map((m) => <Chip key={m.key} p={p} label={m.label} on={d.mustHaves.includes(m.key)}
              onPress={() => set({ mustHaves: d.mustHaves.includes(m.key) ? d.mustHaves.filter((x) => x !== m.key) : [...d.mustHaves, m.key] })} testID={`wp-must-${m.key}`} />)}
          </View>
          <Hint p={p}>We show which ones each apartment has, using the amenities the host listed.</Hint>
        </View>
      ) : null}

      {error ? <Text style={{ color: p.danger, fontWeight: '600' }} accessibilityLiveRegion="polite">{error}</Text> : null}

      {stepped ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <Btn p={p} kind="outline" label="Back" onPress={() => (step > 0 ? setStep(step - 1) : onSkip?.())} disabled={step === 0 && !onSkip} />
          {step < STEPS.length - 1 ? (
            <Btn p={p} label="Next" testID="wp-next" onPress={() => {
              const v = step === 0 ? validateWholePrefs(d, true) : validateWholePrefs(d, false);
              if (v) { setError(v); return; }
              setError(null); setStep(step + 1);
            }} />
          ) : <Btn p={p} label={saving ? 'Saving…' : 'Finish'} onPress={save} busy={saving} testID="wp-finish" />}
        </View>
      ) : (
        <Btn p={p} kind={secondarySave ? 'outline' : undefined} label={saving ? 'Saving…' : 'Save preferences'} onPress={save} busy={saving} testID="wp-save" />
      )}
    </View>
  );
}
