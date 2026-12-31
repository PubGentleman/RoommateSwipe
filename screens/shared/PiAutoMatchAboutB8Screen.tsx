import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Platform } from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isAutoMatchEnabled, setAutoMatchEnabled, updateAutoMatchPreferences } from '../../services/piAutoMatchService';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { needsRoommates } from '../../utils/renterIntentUtils';
import { notify } from '../../components/batch8/b8notify';
import { AppearancePicker } from '../../components/AppearancePicker';
import {
  B8, B8Page, B8Grid, B8Card, B8ToggleRow, B8LinkRow, B8Text, B8Pill, BODY, DISPLAY,
} from '../../components/batch8/b8ui';

const SIZES = [2, 3, 4];

function appVersion(): string {
  const c: any = Constants;
  return String(c?.expoConfig?.version || c?.manifest?.version || '').trim();
}

/** S25 Pi auto-match settings, S12 About in-app and S08 Appearance. Shared by web and native. */
export default function PiAutoMatchAboutB8Screen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth() as any;
  const isWeb = Platform.OS === 'web';
  const go = (web: string, native: string) => { try { navigation.navigate((isWeb ? web : native) as any); } catch { /* no-op */ } };
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const isRoommateSeeker = needsRoommates((user as any)?.profileData?.apartment_search_type);
  const isHost = !!(user?.hostType || user?.role === 'host');

  useEffect(() => {
    let live = true;
    if (!user?.id) { setLoading(false); return; }
    Promise.all([isAutoMatchEnabled(user.id), fetchMyProfileRow()])
      .then(([en, p]: any) => {
        if (!live) return;
        setEnabled(!!en);
        const rm = p?.data?.desired_roommate_count;
        if (typeof rm === 'number' && rm >= 1 && rm <= 3) setSize(rm + 1);
      })
      .catch(() => undefined)
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [user?.id]);

  const onToggle = async (next: boolean) => {
    if (!user?.id) return;
    setEnabled(next);
    const ok = await setAutoMatchEnabled(user.id, next);
    if (!ok) { setEnabled(!next); notify('Could not update. Try again.'); }
  };
  const onSize = async (people: number) => {
    if (!user?.id) return;
    const prev = size;
    setSize(people);
    const ok = await updateAutoMatchPreferences(user.id, { desired_roommate_count: people - 1 });
    if (!ok) { setSize(prev); notify('Could not save preferences'); }
  };

  const version = appVersion();
  return (
    <B8Page title="Pi auto-match & About" testID="pi-automatch-about">
      <B8Grid>
        <B8Card testID="pi-automatch-card" right={null}>
          <View style={{ flexDirection: 'row', marginBottom: 6 }}><B8Pill label="✦ Pi auto-match" tone="coral" /></View>
          {loading ? <ActivityIndicator color={B8.ink} /> : isHost || !isRoommateSeeker ? (
            <B8Text muted testID="pi-automatch-unavailable">Pi auto-match is available when you're looking for roommates.</B8Text>
          ) : (
            <>
              <B8ToggleRow title="Let Pi suggest compatible groups" sub="When turned on, Pi can invite you to 2–4 person NYC groups that match your budget, dates, and areas." value={enabled} onChange={onToggle} testID="pi-automatch-toggle" last />
              <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink, marginTop: 8 }, BODY]}>Preferred group size</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                {SIZES.map((n) => {
                  const on = size === n;
                  return (
                    <Pressable key={n} onPress={() => onSize(n)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={'pi-automatch-size-' + n}
                      style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: on ? B8.ink : B8.lineStrong, backgroundColor: on ? B8.ink : B8.card, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[{ fontSize: 14, fontWeight: '700', color: on ? '#FFFFFF' : B8.ink }, BODY]}>{n + ' people'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </B8Card>

        <View style={{ gap: 16 }}>
          <B8Card title="About Rhome" testID="about-card">
            <B8Text muted>Free to start for hosts and renters. Built for NYC roommates and apartment sharing.</B8Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
              <B8Text>App version</B8Text>
              <B8Text testID="about-version">{version || '—'}</B8Text>
            </View>
            <B8LinkRow title="Terms · Privacy · Help" action="Open" onPress={() => go('WebTermsOfService', 'TermsOfService')} testID="about-terms" />
            <B8LinkRow title="Privacy policy" onPress={() => go('WebPrivacyPolicy', 'PrivacyPolicy')} testID="about-privacy" />
            <B8LinkRow title="Help" onPress={() => go('WebContact', 'HelpFaq')} testID="about-help" last />
          </B8Card>
          {!isWeb ? (
            <B8Card title="Appearance" testID="appearance-card">
              <AppearancePicker />
            </B8Card>
          ) : null}
        </View>
      </B8Grid>
    </B8Page>
  );
}
