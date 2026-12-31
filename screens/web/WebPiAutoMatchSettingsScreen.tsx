import PiAutoMatchCard from '../../components/batch8/PiAutoMatchCard';
import { useB8Wide, DISPLAY } from '../../components/batch8/b8ui';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { GENDER_PREFERENCES_ENABLED } from '../../constants/featureFlags';
import { RoommateGenderOptIn, genderOptInSavedFields } from '../../components/RoommateGenderOptIn';
import { gateGenderPreferenceChange } from '../../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../../utils/genderPreferenceConfirmStore';
import { useConfirm } from '../../contexts/ConfirmContext';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';
import { withLoadTimeout } from '../../utils/authBootstrap';
import { useAuth } from '../../contexts/AuthContext';
import {
  isAutoMatchEnabled,
  setAutoMatchEnabled,
  updateAutoMatchPreferences,
  getAutoMatchStats,
  getUserAutoGroups,
} from '../../services/piAutoMatchService';
import { normalizeRenterPlan, getRenterPlanLimits } from '../../constants/renterPlanLimits';
import { needsRoommates } from '../../utils/renterIntentUtils';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { RenterGateArea } from '../../components/renterPaywall/RenterGate';

import { palette } from '../../constants/tokens';
const PI_AMBER = '#5F6368';
const BLUE = '#111111';
const GREEN = '#166534';
const GOLD = '#5F6368';

const ROOMMATE_OPTIONS = ['No preference', '1 roommate', '2 roommates', '3 roommates', '4+ roommates'];
const BEDROOM_OPTIONS = ['No preference', 'Studio', '1 bedroom', '2 bedrooms', '3 bedrooms', '4+ bedrooms'];
const GENDER_OPTIONS = ['Any', 'Same gender', 'Male only', 'Female only'];

const ROOMMATE_NUMS: Record<string, number> = {
  'No preference': 0, '1 roommate': 1, '2 roommates': 2, '3 roommates': 3, '4+ roommates': 4,
};
const BEDROOM_NUMS: Record<string, number> = {
  'No preference': 0, 'Studio': -1, '1 bedroom': 1, '2 bedrooms': 2, '3 bedrooms': 3, '4+ bedrooms': 4,
};
const GENDER_KEYS: Record<string, string> = {
  'Any': 'any', 'Same gender': 'same_gender', 'Male only': 'male_only', 'Female only': 'female_only',
};

const STATUS_STYLES: Record<string, { bg: string; color: string; label: string }> = {
  forming: { bg: '#F2F3F5', color: GOLD, label: 'Forming' },
  ready: { bg: 'rgba(74,222,128,0.15)', color: GREEN, label: 'Ready' },
  claimed: { bg: '#F2F3F5', color: PI_AMBER, label: 'Claimed' },
  dissolved: { bg: 'rgba(148,163,184,0.18)', color: '#4B5563', label: 'Dissolved' },
};

function ChipGroup({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={s.prefLabel}>{label}</Text>
      <View style={s.chipRow}>
        {options.map((o) => {
          const active = value === o;
          return (
            <Pressable key={o} onPress={() => onChange(o)} style={[s.chip, active && { borderColor: '#111111', backgroundColor: '#111111' }]}>
              <Text style={[s.chipText, active && { color: '#FFFFFF' }]}>{o}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Toggle({ on, onPress, disabled }: { on: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[s.toggle, on && { backgroundColor: 'rgba(255,90,74,0.5)' }, disabled && { opacity: 0.5 }]}>
      <View style={[s.toggleKnob, { backgroundColor: '#888', left: 2 }, on && { left: 24, backgroundColor: C.primary }]} />
    </Pressable>
  );
}

function PlanRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={s.planRow}>
      <Text style={s.planLabel}>{label}</Text>
      <Text style={[s.planValue, accent && { color: '#C62F28' }]}>{value}</Text>
    </View>
  );
}

function fmtDate(v: any): string {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const ROOMMATE_LABEL_BY_NUM: Record<number, string> = {
  0: 'No preference', 1: '1 roommate', 2: '2 roommates', 3: '3 roommates', 4: '4+ roommates',
};
const BEDROOM_LABEL_BY_NUM: Record<number, string> = {
  [-1]: 'Studio', 0: 'No preference', 1: '1 bedroom', 2: '2 bedrooms', 3: '3 bedrooms', 4: '4+ bedrooms',
};
const GENDER_LABEL_BY_KEY: Record<string, string> = {
  any: 'Any', same_gender: 'Same gender', male_only: 'Male only', female_only: 'Female only', nonbinary_only: 'Non-binary', women_and_nonbinary: 'Women & Non-binary',
};
const PRIORITY_LABEL: Record<string, string> = {
  standard: 'Standard', priority: 'Priority', highest: 'Highest',
};

export default function WebPiAutoMatchSettingsScreen() {
  const navigation = useNavigation<any>();
  const wide = useB8Wide();
  const { user } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [roommates, setRoommates] = useState<string>('No preference');
  const [bedrooms, setBedrooms] = useState<string>('No preference');
  const [gender, setGender] = useState<string>('Any');
  // Dec 24 2026: explicit opt-in toggle, OFF by default; persisted in profiles.gender_filter_opt_in.
  const [genderOptIn, setGenderOptIn] = useState<boolean>(false);
  const [stats, setStats] = useState<any>({ totalGroups: 0, pendingInvites: 0, lastMatchAttempt: null });
  const [groups, setGroups] = useState<any[]>([]);

  const renterPlan = normalizeRenterPlan((user as any)?.subscription?.plan);
  const planLimits = getRenterPlanLimits(renterPlan);
  const isRoommateSeeker = needsRoommates((user as any)?.profileData?.apartment_search_type);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    try {
      const [en, st, gs, profile] = await withLoadTimeout(
        Promise.all([
          isAutoMatchEnabled(user.id),
          getAutoMatchStats(user.id),
          getUserAutoGroups(user.id),
          // Own row only, through get_my_profile(): the roommate gender preference is a private column (draft 89).
          fetchMyProfileRow(),
        ]),
        15000,
        'Loading auto-match settings is taking longer than expected. Please try again.',
      );
      setEnabled(en);
      setStats(st);
      setGroups(gs || []);
      const p = profile?.data;
      if (p) {
        const rmNum = typeof p.desired_roommate_count === 'number' ? p.desired_roommate_count : null;
        const bdNum = typeof p.desired_bedroom_count === 'number' ? p.desired_bedroom_count : null;
        const gKey = (p.household_gender_preference as string) || 'any';
        if (rmNum != null) {
          const clamped = Math.max(0, Math.min(rmNum, 4));
          setRoommates(ROOMMATE_LABEL_BY_NUM[clamped] || 'No preference');
        }
        if (bdNum != null) {
          const clamped = bdNum === -1 ? -1 : Math.max(0, Math.min(bdNum, 4));
          setBedrooms(BEDROOM_LABEL_BY_NUM[clamped] || 'No preference');
        }
        setGender(GENDER_LABEL_BY_KEY[gKey] || 'Any');
        setGenderOptIn(p.gender_filter_opt_in === true);
      }
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load auto-match settings.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const upgrade = () => { try { navigation.navigate('WebPlans' as any); } catch { /* no-op */ } };

  const onToggle = async () => {
    if (!user) return;
    const next = !enabled;
    setEnabled(next);
    const ok = await setAutoMatchEnabled(user.id, next);
    if (!ok) { setEnabled(!next); notify('Could not update. Try again.'); }
    else notify(next ? 'Auto-match enabled' : 'Auto-match disabled');
  };

  const onSavePrefs = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const ok = await updateAutoMatchPreferences(user.id, {
        desired_roommate_count: ROOMMATE_NUMS[roommates] ?? 0,
        desired_bedroom_count: BEDROOM_NUMS[bedrooms] ?? 0,
        ...(GENDER_PREFERENCES_ENABLED ? genderOptInSavedFields({ optedIn: genderOptIn, preference: GENDER_KEYS[gender] ?? gender }) : {}),
      });
      notify(ok ? 'Preferences saved' : 'Could not save preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <RenterGateArea reason="pi" mode="lock">
      <ScrollView
        style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }}
        contentContainerStyle={{ paddingHorizontal: wide ? 28 : 16, paddingTop: wide ? 28 : 16, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 760 }}
      >
        <Pressable onPress={back} style={s.backLink}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="arrow-left" size={14} color={C.ink2} />
            <Text style={{ color: C.ink2, fontSize: 14 }}>Back to profile</Text>
          </View>
        </Pressable>

        <Text accessibilityRole="header" style={[{ fontSize: 24, fontWeight: '800', color: '#111111', marginBottom: 16 }, DISPLAY]}>Pi auto-match</Text>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : loadError ? (
          <View style={{ padding: 48, alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 14, color: C.ink2, textAlign: 'center' }}>{loadError}</Text>
            <Pressable onPress={() => load()} accessibilityRole="button" style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: R.md, backgroundColor: C.primary }}>
              <Text style={{ color: '#111111', fontWeight: '700' }}>Try again</Text>
            </Pressable>
          </View>
        ) : !isRoommateSeeker ? (
          <View style={[s.card, { alignItems: 'center', paddingVertical: 36 }]}>
            <Feather name="users" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontSize: 16, fontWeight: '700', color: C.ink, textAlign: 'center' }}>Not in roommate mode</Text>
            <Text style={{ marginTop: 6, fontSize: 14, color: C.ink2, textAlign: 'center', maxWidth: 420, lineHeight: 19 }}>
              Pi Auto-Match is only available when you&apos;re looking for roommates. Update your search intent in Settings.
            </Text>
            <Pressable onPress={back} style={[s.upgradeBtn, { marginTop: 16, paddingHorizontal: 24 }]}>
              <Text style={s.upgradeBtnText}>Go back</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={[s.statusInd, { backgroundColor: enabled ? 'rgba(255,90,74,0.08)' : 'rgba(148,163,184,0.10)', borderColor: enabled ? 'rgba(255,90,74,0.3)' : C.line }]}>
              <Feather name={enabled ? 'search' : 'pause-circle'} size={16} color={enabled ? '#C62F28' : C.ink3} />
              <Text style={[s.statusText, { color: enabled ? BLUE : C.ink3 }]}>{enabled ? 'Pi is searching for matches' : 'Auto-match is paused'}</Text>
            </View>

            <PiAutoMatchCard
              enabled={enabled}
              onToggle={() => { void onToggle(); }}
              roommates={ROOMMATE_NUMS[roommates] ?? 0}
              onRoommates={async (count) => {
                if (!user) return;
                const prev = roommates;
                setRoommates(ROOMMATE_LABEL_BY_NUM[count]);
                const ok = await updateAutoMatchPreferences(user.id, { desired_roommate_count: count });
                if (!ok) { setRoommates(prev); notify('Could not save preferences'); }
              }}
            />

            <View style={s.card}>
              <View style={s.cardHeader}>
                <Feather name="settings" size={16} color={C.primary} />
                <Text style={s.cardHeaderText}>Matching preferences</Text>
              </View>
              <ChipGroup label="Other group size options" options={[ROOMMATE_OPTIONS[0], ROOMMATE_OPTIONS[4]]} value={roommates} onChange={setRoommates} />
              <ChipGroup label="Desired bedrooms" options={BEDROOM_OPTIONS} value={bedrooms} onChange={setBedrooms} />
              {GENDER_PREFERENCES_ENABLED ? (
                <RoommateGenderOptIn
                  value={{ optedIn: genderOptIn, preference: GENDER_KEYS[gender] ?? gender }}
                  onChange={(next) => { setGenderOptIn(next.optedIn); setGender(GENDER_LABEL_BY_KEY[next.preference] ?? next.preference); }}
                  userId={user?.id}
                  ask={(o) => confirm(o)}
                />
              ) : null}
              <Pressable style={[s.saveBtn, saving && { opacity: 0.7 }]} disabled={saving} onPress={onSavePrefs}>
                <Text style={s.saveBtnText}>{saving ? 'Saving…' : 'Save preferences'}</Text>
              </Pressable>
            </View>

            <View style={s.card}>
              <View style={s.cardHeader}>
                <Feather name="zap" size={16} color={C.primary} />
                <Text style={s.cardHeaderText}>Your plan: {planLimits.label}</Text>
              </View>
              <PlanRow
                label="Max pending groups"
                value={planLimits.maxPendingAutoGroups < 0 ? 'Unlimited' : String(planLimits.maxPendingAutoGroups)}
              />
              <PlanRow
                label="Match priority"
                value={PRIORITY_LABEL[planLimits.autoMatchPriority] || 'Standard'}
                accent
              />
              <PlanRow
                label="Pi messages/day"
                value={planLimits.piMessagesPerDay < 0 ? 'Unlimited' : String(planLimits.piMessagesPerDay)}
              />
              {planLimits.autoMatchPriority !== 'highest' ? (
                <Pressable style={s.upgradeBtn} onPress={upgrade}>
                  <Feather name="arrow-up-circle" size={16} color="#111111" />
                  <Text style={s.upgradeBtnText}>Upgrade for priority matching</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={s.card}>
              <View style={s.cardHeader}>
                <Feather name="trending-up" size={16} color={C.primary} />
                <Text style={s.cardHeaderText}>Activity</Text>
              </View>
              <View style={s.statsGrid}>
                <View style={s.statItem}>
                  <Text style={s.statNumber}>{stats.totalGroups}</Text>
                  <Text style={s.statLabel}>Total groups</Text>
                </View>
                <View style={s.statItem}>
                  <Text style={s.statNumber}>{stats.pendingInvites}</Text>
                  <Text style={s.statLabel}>Pending</Text>
                </View>
                <View style={s.statItem}>
                  <Text style={[s.statNumber, { fontSize: 14 }]}>{fmtDate(stats.lastMatchAttempt)}</Text>
                  <Text style={s.statLabel}>Last match</Text>
                </View>
              </View>
            </View>

            <View style={{ marginBottom: 16 }}>
              <View style={[s.cardHeader, { marginBottom: 12 }]}>
                <Feather name="folder" size={16} color={C.primary} />
                <Text style={s.cardHeaderText}>Your Pi groups</Text>
              </View>
              {groups.length === 0 ? (
                <View style={[s.card, { alignItems: 'center', paddingVertical: 28 }]}>
                  <Feather name="inbox" size={26} color={C.ink3} />
                  <Text style={{ marginTop: 10, color: C.ink, fontWeight: '700' }}>No Pi groups yet</Text>
                  <Text style={{ marginTop: 4, color: C.ink2, fontSize: 14, textAlign: 'center' }}>Pi will assemble groups for you in the background.</Text>
                </View>
              ) : (
                groups.map((g, idx) => {
                  const sty = STATUS_STYLES[g.status] || STATUS_STYLES.forming;
                  return (
                    <View key={g.id || idx} style={s.groupItem}>
                      <View style={s.groupTop}>
                        <View style={[s.statusBadge, { backgroundColor: sty.bg }]}>
                          <Text style={[s.statusBadgeText, { color: sty.color }]}>{sty.label}</Text>
                        </View>
                        <Text style={s.groupDate}>{fmtDate(g.created_at)}</Text>
                      </View>
                      <View style={s.groupDetailRow}>
                        <Feather name="users" size={13} color={C.ink2} />
                        <Text style={s.groupDetailText}>{g.member_count || g.max_members || 4} members max</Text>
                      </View>
                      <View style={s.groupDetailRow}>
                        <Feather name="map-pin" size={13} color={C.ink2} />
                        <Text style={s.groupDetailText}>{g.city || g.location || '—'}</Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>

            <View style={s.infoNote}>
              <Feather name="info" size={14} color={C.ink3} />
              <Text style={s.infoNoteText}>
                Pi runs periodically to assemble groups. You will receive a notification when a match is found. Invites expire after 48 hours if not accepted.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
          </RenterGateArea>
    </WebPage>
  );
}

const s = StyleSheet.create({
  backLink: { marginBottom: 20, alignSelf: 'flex-start' },

  hero: { backgroundColor: '#FFF1EF', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: R.xl, padding: 28, marginBottom: 16, alignItems: 'center' },
  heroIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  heroTitle: { fontSize: 22, fontWeight: '700', color: '#111111', marginBottom: 8 },
  heroSub: { fontSize: 14, color: '#4B5563', textAlign: 'center', maxWidth: 420, lineHeight: 22 },

  statusInd: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: R.md, borderWidth: 1, marginBottom: 16 },
  statusText: { fontSize: 14, fontWeight: '700', flex: 1 },

  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: R.lg, padding: 18, marginBottom: 16 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingLabel: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 4 },
  settingDesc: { fontSize: 14, color: C.ink2, lineHeight: 19 },

  toggle: { width: 48, height: 26, borderRadius: 13, backgroundColor: C.line, position: 'relative' },
  toggleKnob: { width: 22, height: 22, borderRadius: 11, position: 'absolute', top: 2 },

  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cardHeaderText: { fontSize: 16, fontWeight: '700', color: C.ink },

  prefLabel: { fontSize: 14, fontWeight: '600', color: C.ink2, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', minHeight: 44, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: 'transparent' },
  chipText: { fontSize: 14, fontWeight: '600', color: C.ink2 },

  saveBtn: { minHeight: 44, paddingVertical: 12, backgroundColor: C.primary, borderRadius: R.md, alignItems: 'center', marginTop: 6 },
  saveBtnText: { color: '#111111', fontSize: 14, fontWeight: '700' },

  planRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  planLabel: { fontSize: 14, color: C.ink2 },
  planValue: { fontSize: 14, fontWeight: '700', color: C.ink },
  upgradeBtn: { borderWidth: 1.5, borderColor: '#111111', minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, backgroundColor: '#FFFFFF', borderRadius: R.md, marginTop: 14 },
  upgradeBtnText: { fontSize: 14, fontWeight: '700', color: '#111111' },

  statsGrid: { flexDirection: 'row', gap: 12 },
  statItem: { flex: 1, alignItems: 'center' },
  statNumber: { fontSize: 22, fontWeight: '800', color: C.ink },
  statLabel: { fontSize: 14, color: C.ink2, marginTop: 4, textAlign: 'center' },

  groupItem: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 14, marginBottom: 8 },
  groupTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  statusBadge: { paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999 },
  statusBadgeText: { fontSize: 14, fontWeight: '700' },
  groupDate: { fontSize: 14, color: C.ink3 },
  groupDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  groupDetailText: { fontSize: 14, color: C.ink2 },

  infoNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4, marginTop: 8, marginBottom: 24 },
  infoNoteText: { fontSize: 14, color: C.ink2, lineHeight: 19, flex: 1 },
});
