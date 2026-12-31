/**
 * Settings / Profile: later-edit home for the optional age-range and zodiac roommate settings (Dec 25 2026).
 * Native had no place to change these after onboarding (the native Edit profile screen has no Matching extras step), and the
 * consent copy promises people can change optional settings later. Web keeps Edit profile -> Matching extras; this card is also
 * shown in web Settings so both platforms have one Settings home. Renters only. Everything stays as saved; nothing defaults ON.
 * Saves only the six age/zodiac columns through saveOwnProfileRow, same mapping as onboarding (matchingExtrasToProfileUpdates).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Modal, Platform, ScrollView, KeyboardAvoidingView, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { B1, D3Button, D3Card } from './d3/batch1Tokens';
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
  const [editing, setEditing] = useState(false);
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const insets = useSafeAreaInsets();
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
      setEditing(false);
    } catch {
      setNote('Could not save these settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    if (saving) return;
    setValue(saved);
    setNote(null);
    setEditing(false);
  };

  return (
    <View testID="settings-matching-extras" style={{ paddingVertical: 10, gap: 8 }}>
      <Text style={{ fontSize: 15, fontWeight: '600', color: theme.text }}>Optional roommate matching extras</Text>
      <Text style={{ fontSize: 14, color: theme.textSecondary, lineHeight: 20 }}>
        Age range and zodiac for roommate matching. Both are optional and stay off unless you turn them on.
      </Text>
      <D3Button
        label="Edit matching extras"
        variant="outline"
        disabled={!loaded}
        onPress={() => { setValue(saved); setNote(null); setEditing(true); }}
        testID="settings-matching-extras-edit"
        style={{ alignSelf: 'flex-start' }}
      />
      {!editing && note ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, color: note === 'Saved.' ? theme.textSecondary : '#B91C1C' }}>{note}</Text> : null}
      <Modal visible={editing} transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={cancel}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          enabled={!desktop}
          style={{ flex: 1, backgroundColor: 'rgba(17, 17, 17, 0.44)', justifyContent: desktop ? 'center' : 'flex-end', alignItems: desktop ? 'center' : 'stretch', padding: desktop ? 16 : 0, paddingTop: desktop ? 16 : 24 }}
        >
          <D3Card
            testID="settings-matching-extras-editor"
            style={{ width: desktop ? 480 : '100%', maxWidth: desktop ? 480 : '100%', maxHeight: '100%', flexShrink: 1, minHeight: 0, padding: 0, overflow: 'hidden', ...(desktop ? {} : { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24 }) }}
          >
            <ScrollView style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }} contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
              <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: B1.ink, fontFamily: B1.fontHeading }}>Optional roommate matching extras</Text>
              <MatchingExtrasOptIn value={value} onChange={(v) => { if (!saving) { setValue(v); setNote(null); } }} />
              {editing && note ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, color: B1.link }}>{note}</Text> : null}
            </ScrollView>
            <View style={{ flexDirection: 'row', flexShrink: 0, gap: 12, alignItems: 'center', paddingTop: 12, paddingBottom: desktop ? 20 : 16 + insets.bottom, paddingHorizontal: desktop ? 20 : 16, borderTopWidth: 1, borderTopColor: B1.hairline, backgroundColor: B1.card }}>
              <D3Button label="Cancel" variant="outline" onPress={cancel} disabled={saving} testID="settings-matching-extras-cancel" style={{ minHeight: 48 }} />
              <D3Button
                label={saving ? 'Saving…' : 'Save'}
                onPress={() => { void save(); }}
                disabled={!dirty || saving}
                testID="settings-matching-extras-save"
                accessibilityLabel="Save age range and zodiac settings"
                style={{ flex: 1, minHeight: 48 }}
              />
            </View>
          </D3Card>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

export default MatchingExtrasSettingsCard;
