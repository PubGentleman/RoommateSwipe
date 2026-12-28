/**
 * Settings / Profile: later-edit home for the optional age-range and zodiac roommate settings (Dec 25 2026).
 * Native had no place to change these after onboarding (the native Edit profile screen has no Matching extras step), and the
 * consent copy promises people can change optional settings later. Web keeps Edit profile -> Matching extras; this card is also
 * shown in web Settings so both platforms have one Settings home. Renters only. Everything stays as saved; nothing defaults ON.
 * Saves only the six age/zodiac columns through saveOwnProfileRow, same mapping as onboarding (matchingExtrasToProfileUpdates).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { fetchMyProfileRow, saveOwnProfileRow } from '../lib/publicColumns';
import { MATCHING_FLAGS } from '../utils/matchingCore';
import {
  MatchingExtrasOptIn, EMPTY_MATCHING_EXTRAS, matchingExtrasFromProfile, matchingExtrasToProfileUpdates, type MatchingExtrasValue,
} from './MatchingExtrasOptIn';

export function MatchingExtrasSettingsCard() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const [value, setValue] = useState<MatchingExtrasValue>(EMPTY_MATCHING_EXTRAS);
  const [saved, setSaved] = useState<MatchingExtrasValue>(EMPTY_MATCHING_EXTRAS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const isRenter = (user as any)?.role === 'renter';

  useEffect(() => {
    let cancelled = false;
    if (!user?.id || !isRenter || !MATCHING_FLAGS.ageZodiacOptIn) return;
    fetchMyProfileRow().then(({ data }) => {
      if (cancelled) return;
      const v = matchingExtrasFromProfile(data as any);
      setValue(v);
      setSaved(v);
      setLoaded(true);
    }).catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [user?.id, isRenter]);

  if (!MATCHING_FLAGS.ageZodiacOptIn || !user?.id || !isRenter) return null;

  const dirty = JSON.stringify(value) !== JSON.stringify(saved);

  const save = async () => {
    setSaving(true);
    setNote(null);
    try {
      const { error } = await saveOwnProfileRow({ user_id: user.id, ...matchingExtrasToProfileUpdates(value) });
      if (error) throw error;
      const next = matchingExtrasFromProfile({ ...matchingExtrasToProfileUpdates(value) });
      setSaved(next);
      setValue(next);
      setNote('Saved.');
    } catch {
      setNote('Could not save these settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View testID="settings-matching-extras" style={{ paddingVertical: 10, gap: 8 }}>
      <Text style={{ fontSize: 15, fontWeight: '600', color: theme.text }}>Optional roommate matching extras</Text>
      <Text style={{ fontSize: 14, color: theme.textSecondary, lineHeight: 20 }}>
        Age range and zodiac for roommate matching. Both are optional and stay off unless you turn them on.
      </Text>
      {loaded ? <MatchingExtrasOptIn value={value} onChange={(v) => { setValue(v); setNote(null); }} /> : null}
      {loaded ? (
        <Pressable
          testID="settings-matching-extras-save"
          accessibilityRole="button"
          accessibilityLabel="Save age range and zodiac settings"
          disabled={!dirty || saving}
          onPress={() => { void save(); }}
          style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#FF5A4A', opacity: !dirty || saving ? 0.5 : 1 }}
        >
          <Text style={{ color: '#111111', fontWeight: '700', fontSize: 14 }}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      ) : null}
      {note ? <Text style={{ fontSize: 14, color: note === 'Saved.' ? theme.textSecondary : '#B91C1C' }}>{note}</Text> : null}
    </View>
  );
}

export default MatchingExtrasSettingsCard;
