/**
 * Settings: renter roommate gender preference opt-in (Dec 24 2026). Same saved values as the roommate preference screens:
 * profiles.gender_filter_opt_in (OFF by default) + profiles.household_gender_preference. Saved to the account, so it stays
 * as set across reloads. Shown to renters only.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { fetchMyProfileRow, saveOwnProfileRow } from '../lib/publicColumns';
import { RoommateGenderOptIn, genderOptInSavedFields, genderOptInFromStored, type GenderOptInState } from './RoommateGenderOptIn';
import { GENDER_PREFERENCES_ENABLED } from '../constants/featureFlags';

export function RoommateGenderSettingsToggle() {
  const { user } = useAuth();
  const { confirm } = useConfirm();
  const [state, setState] = useState<GenderOptInState>({ optedIn: false, preference: 'any' });
  const isRenter = (user as any)?.role === 'renter';

  useEffect(() => {
    let cancelled = false;
    if (!user?.id || !isRenter) return;
    fetchMyProfileRow().then(({ data }) => {
      if (!cancelled && data) setState(genderOptInFromStored((data as any).household_gender_preference, (data as any).gender_filter_opt_in));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user?.id, isRenter]);

  if (!GENDER_PREFERENCES_ENABLED || !user?.id || !isRenter) return null;

  const change = (next: GenderOptInState) => {
    const prev = state;
    setState(next);
    saveOwnProfileRow({ user_id: user.id, ...genderOptInSavedFields(next) }).then(({ error }) => { if (error) setState(prev); }).catch(() => setState(prev));
  };

  return (
    <View testID="settings-roommate-gender" style={{ paddingVertical: 10 }}>
      <RoommateGenderOptIn value={state} onChange={change} userId={user.id} ask={(o) => confirm(o)} />
    </View>
  );
}
