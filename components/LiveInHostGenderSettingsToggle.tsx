/**
 * Settings: live-in host gender toggle (Errol, Dec 24 2026). The ONLY place this switch exists.
 * Shown only to an individual host (never agent / broker / company) who has at least one qualifying live-in room listing
 * (host_lives_in, room/shared room, non-publicly-assisted attestation). OFF by default; saved to
 * profiles.live_in_host_gender_opt_in so it stays as set across reloads. Browse renters reads it; it has no switch of its own.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Switch } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { fetchMyLiveInHostGenderOptIn, saveMyLiveInHostGenderOptIn, fetchMyListingsForGenderGate } from '../services/liveInHostGenderService';
import { hostGenderSettingsToggleAvailable } from '../utils/liveInHostGenderAccess';
import { SETTINGS_TOGGLE_COLORS } from '../constants/settingsToggleColors';

export function LiveInHostGenderSettingsToggle({ ink = '#111111', muted = '#4B5563' }: { ink?: string; muted?: string }) {
  const { user } = useAuth();
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const u: any = user;
    if (!u?.id || u.role !== 'host') { setAvailable(false); return; }
    (async () => {
      const [listings, saved] = await Promise.all([fetchMyListingsForGenderGate(u.id), fetchMyLiveInHostGenderOptIn()]);
      if (cancelled) return;
      setAvailable(hostGenderSettingsToggleAvailable(u, listings));
      setOn(saved);
    })().catch(() => { if (!cancelled) setAvailable(false); });
    return () => { cancelled = true; };
  }, [user?.id, (user as any)?.role]);

  if (!available || !user?.id) return null;

  const flip = async (next: boolean) => {
    setSaving(true);
    setNote(null);
    const ok = await saveMyLiveInHostGenderOptIn(user.id, next);
    setSaving(false);
    if (ok) setOn(next);
    else setNote('Could not save this setting yet. Please try again later.');
  };

  return (
    <View testID="settings-live-in-host-gender" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: ink }}>See and filter renters by gender</Text>
        <Text style={{ fontSize: 14, color: muted, marginTop: 2, lineHeight: 20 }}>
          Optional, and off unless you turn it on. Only applies to a room or shared room in a unit you live in that is not publicly assisted housing (you confirm this on the listing). It never applies to hosts who do not live in the unit, brokers, agents, companies, or whole-unit listings. Renters who did not share a gender are not shown when you pick Female, Male or Non-binary. This is the only place to change it.
        </Text>
        {note ? <Text style={{ fontSize: 14, color: '#B91C1C', marginTop: 4 }}>{note}</Text> : null}
      </View>
      <View style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Switch
        testID="settings-live-in-host-gender-toggle"
        value={on}
        disabled={saving}
        onValueChange={(v) => { void flip(v); }}
        trackColor={{ false: SETTINGS_TOGGLE_COLORS.trackOff, true: SETTINGS_TOGGLE_COLORS.trackOn }}
        thumbColor={SETTINGS_TOGGLE_COLORS.thumb}
        {...({ activeThumbColor: SETTINGS_TOGGLE_COLORS.thumb } as any)}
        accessibilityLabel="See and filter renters by gender"
      />
      </View>
    </View>
  );
}
