import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useEffect, useState } from 'react';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT } from '../../utils/money';
import { View, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { WebPage, C, R, Card, Button, H1, H2, Sub } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import WholeApartmentPrefsForm from '../../components/wholeApartment/WholeApartmentPrefsForm';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { notify } from './_actions';
import { getMyProfile, updateProfile } from '../../services/profileService';
import { TransitInputs, useCommuteDraft } from '../../components/TransitInputs';
import { normTrains } from '../../supabase/functions/_shared/matching/transit';
import { resetMyTransitCache } from '../../hooks/useMyTransit';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
import PetsFields, { EMPTY_PETS_FORM, petsFormFromRow, petsFormToSave, petsNeedReview, type PetsFormValue } from '../../components/PetsFields';

const ROOM_TYPES = ['private_room', 'shared_room', 'studio', 'one_bedroom', 'two_bedroom_plus'];
const LEASE = ['month_to_month', '6_months', '12_months', 'flexible'];
const LISTING = ['room', 'entire_apartment', 'any'] as const;

function Chip({ label, on, onPress }: any) {
  return (
    <Pressable onPress={onPress} style={{
      paddingHorizontal: 14, paddingVertical: 9, borderRadius: R.full,
      borderWidth: 1, borderColor: on ? C.primary : C.line,
      backgroundColor: on ? C.primaryLight : C.bg,
    }}>
      <Sub style={{ color: on ? C.primaryDark : C.ink2, fontWeight: '700', textTransform: 'capitalize' }}>
        {String(label).replace(/_/g, ' ')}
      </Sub>
    </Pressable>
  );
}

function Field({ label, children }: any) {
  return (
    <View style={{ gap: 8 }}>
      <Sub style={{ color: C.ink, fontWeight: '700' }}>{label}</Sub>
      {children}
    </View>
  );
}

function WebRoomApartmentPreferencesScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [moveIn, setMoveIn] = useState('');
  const [lease, setLease] = useState('flexible');
  const [room, setRoom] = useState('private_room');
  const [listingType, setListingType] = useState<typeof LISTING[number]>('any');
  const [neighborhoods, setNeighborhoods] = useState('');
  const [bedroomCount, setBedroomCount] = useState('1');
  const [privateBath, setPrivateBath] = useState(false);
  const [petsForm, setPetsForm] = useState<PetsFormValue>(EMPTY_PETS_FORM);
  const [petsReview, setPetsReview] = useState(false);
  const [trains, setTrains] = useState<string[]>([]);
  const commute = useCommuteDraft();

  useEffect(() => {
    (async () => {
      if (!user?.id) { setLoading(false); return; }
      try {
        const data = await getMyProfile(user.id);
        const p: any = data?.profile || {};
        if (p.budget_min) setBudgetMin(String(p.budget_min));
        if (p.budget_max) setBudgetMax(String(p.budget_max));
        if (p.move_in_date) setMoveIn(p.move_in_date);
        if (p.lease_duration) setLease(p.lease_duration);
        if (p.room_type) setRoom(p.room_type);
        if (p.listing_type_preference) setListingType(p.listing_type_preference);
        if (Array.isArray(p.preferred_neighborhoods)) setNeighborhoods(p.preferred_neighborhoods.join(', '));
        if (p.desired_bedroom_count) setBedroomCount(String(p.desired_bedroom_count));
        if (p.private_bathroom) setPrivateBath(true);
        setPetsForm(petsFormFromRow(p));
        setPetsReview(petsNeedReview(p));
        setTrains(normTrains(p.preferred_trains));
      } catch { /* noop */ }
      setLoading(false);
    })();
  }, [user?.id]);

  const onSave = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      await updateProfile(user.id, {
        budget_min: parseInt(budgetMin, 10) || undefined,
        budget_max: parseInt(budgetMax, 10) || undefined,
        move_in_date: moveIn || undefined,
        lease_duration: lease,
        room_type: room,
        listing_type_preference: listingType,
        preferred_neighborhoods: neighborhoods.split(',').map(s => s.trim()).filter(Boolean),
        desired_bedroom_count: parseInt(bedroomCount, 10) || 1,
        private_bathroom: privateBath,
        // Pets (draft 170): separate facts, only the questions answered are written. (It used to save the attitude 'ok' / 'none' into the has-a-pet column.)
        ...petsFormToSave(petsForm),
        preferred_trains: trains,
      } as any);
      const err = await commute.saveCommute();
      resetMyTransitCache();
      resetMyApartmentFitCache();
      if (err) { alert(err); setSaving(false); return; }
      alert('Preferences saved');
    } catch (e: any) { alert(e?.message); }
    setSaving(false);
  };

  const inputStyle: any = {
    borderWidth: 1, borderColor: C.line, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: C.ink, backgroundColor: C.bg,
    fontSize: 16, outlineStyle: 'none' as any,
  };

  if (loading) {
    return <WebPage bg={WAVE2_D3.canvas}><View style={{ padding: 32 }}><ActivityIndicator color={C.primary} /></View></WebPage>;
  }

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <View style={{ maxWidth: 880, padding: 32, gap: 24, alignSelf: 'center' as any, width: '100%' }}>
        <View>
          <H1>Apartment preferences</H1>
          <Sub style={{ marginTop: 6 }}>Help us match you with the right places</Sub>
        </View>

        <Card style={{ gap: 20 }}>
          <H2>Budget & timing</H2>
          <BudgetRangeSlider
                minValue={budgetMin.trim() ? Number(budgetMin.replace(/[^0-9]/g, '')) || 0 : 0}
                maxValue={budgetMax.trim() ? (Number(budgetMax.replace(/[^0-9]/g, '')) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
                onMinChange={(v) => setBudgetMin(String(v))}
                onMaxChange={(v) => setBudgetMax(v >= BUDGET_NO_LIMIT ? '' : String(v))}
              />
          <Field label="Move-in date">
            <TextInput style={inputStyle} value={moveIn} onChangeText={setMoveIn} placeholder="YYYY-MM-DD" />
          </Field>
          <Field label="Lease length">
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {LEASE.map(l => <Chip key={l} label={l} on={lease === l} onPress={() => setLease(l)} />)}
            </View>
          </Field>
        </Card>

        <Card style={{ gap: 20 }}>
          <H2>Place type</H2>
          <Field label="Looking for">
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {LISTING.map(l => <Chip key={l} label={l} on={listingType === l} onPress={() => setListingType(l)} />)}
            </View>
          </Field>
          <Field label="Room type">
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {ROOM_TYPES.map(r => <Chip key={r} label={r} on={room === r} onPress={() => setRoom(r)} />)}
            </View>
          </Field>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="Bedrooms wanted">
                <TextInput style={inputStyle} value={bedroomCount} onChangeText={setBedroomCount} placeholder="1" keyboardType="numeric" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Must-haves">
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Chip label="Private bath" on={privateBath} onPress={() => setPrivateBath(!privateBath)} />
                </View>
              </Field>
            </View>
          </View>
        </Card>

        <Card style={{ gap: 12 }}>
          <H2>Pets</H2>
          <PetsFields value={petsForm} onChange={setPetsForm} needsReview={petsReview}
            colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg }} />
        </Card>

        <Card style={{ gap: 12 }}>
          <H2>Location</H2>
          <Field label="Preferred neighborhoods (comma separated)">
            <TextInput style={inputStyle} value={neighborhoods} onChangeText={setNeighborhoods} placeholder="Williamsburg, Bushwick, LES" />
          </Field>
        </Card>

        <Card style={{ gap: 12 }}>
          <H2>Commute & trains</H2>
          <TransitInputs lines={trains} onLines={setTrains} draft={commute} theme={{ ink: C.ink, ink2: C.ink2, line: C.line, primary: C.primary, primaryLight: C.primaryLight, bg: C.bg }} />
        </Card>

        <Button label={saving ? 'Saving…' : 'Save preferences'} onPress={onSave} disabled={saving} />
      </View>
    </WebPage>
  );
}

/** Wave 1 (CTO-55): whole-apartment renters edit their search with the whole-apartment form. */
export default function WebApartmentPreferencesScreen() {
  const { user } = useAuth();
  if (user?.id && isWholeRenterProfile(user?.profileData)) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ padding: 24, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
          <H1>Apartment preferences</H1>
          <Sub style={{ marginTop: 6, marginBottom: 16 }}>What you're looking for in a whole apartment</Sub>
          <WholeApartmentPrefsForm userId={user.id} p={WEB_WHOLE_PALETTE} onSaved={() => notify('Apartment preferences saved')} />
        </View>
      </WebPage>
    );
  }
  return <WebRoomApartmentPreferencesScreen />;
}
