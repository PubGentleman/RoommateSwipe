import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { resolveDestination, getMyCommutePrefs, saveMyCommutePrefs, type ResolvedDestination } from '../services/commutePrefsService';
import SubwayLineBadge from './SubwayLineBadge';

/** Subway lines a renter can pick. */
import { palette } from '../constants/tokens';
export const PICKABLE_LINES = ['1', '2', '3', '4', '5', '6', '7', 'A', 'C', 'E', 'B', 'D', 'F', 'M', 'G', 'J', 'Z', 'L', 'N', 'Q', 'R', 'W'];
const COMMUTE_OPTIONS = [20, 30, 40, 50, 60];
const WALK_OPTIONS = [5, 10, 15, 20];

export const COMMUTE_PRIVACY_LINE = 'Private to you. Only used to estimate commute times. Other people never see where you work, and it is never sent to AI.';

export interface TransitInputsValue { lines: string[]; }

/**
 * Optional transit questions: preferred lines, max walk to a train, where you work or study, and the longest commute you want.
 * Lines are saved by the parent (they live on the profile); the commute part saves itself to the private table via `saveCommute()`.
 */
export function useCommuteDraft() {
  const [text, setText] = useState('');
  const [resolved, setResolved] = useState<ResolvedDestination | null>(null);
  const [maxCommute, setMaxCommute] = useState<number | null>(null);
  const [maxWalk, setMaxWalk] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [hadRow, setHadRow] = useState(false);
  useEffect(() => {
    getMyCommutePrefs().then((p) => {
      setHadRow(!!(p.dest || p.maxCommuteMin || p.maxWalkMin));
      if (p.dest && p.destLabel) { setResolved({ kind: p.destKind || 'neighborhood', label: p.destLabel, dest: p.dest }); setText(p.destLabel); }
      setMaxCommute(p.maxCommuteMin); setMaxWalk(p.maxWalkMin); setLoaded(true);
    });
  }, []);
  const saveCommute = async (): Promise<string | null> => {
    // Nothing answered and nothing saved before: do not create an empty private row.
    if (!hadRow && !text.trim() && maxCommute === null && maxWalk === null) return null;
    let r = resolved;
    if (text.trim() && (!r || r.label !== text.trim())) {
      r = await resolveDestination(text);
      if (!r) return "We couldn't find that place. Try a neighborhood or a station name, like Midtown or Times Sq.";
      setResolved(r); setText(r.label);
    }
    if (!text.trim()) r = null;
    await saveMyCommutePrefs({ resolved: r, maxCommuteMin: r ? (maxCommute ?? 45) : maxCommute, maxWalkMin: maxWalk });
    return null;
  };
  return { text, setText, resolved, maxCommute, setMaxCommute, maxWalk, setMaxWalk, loaded, saveCommute };
}

type Theme = { ink: string; ink2: string; line: string; primary: string; primaryLight: string; bg: string };
const defaultTheme: Theme = { ink: '#111111', ink2: '#4A4F55', line: '#E4E6EB', primary: palette.coral, primaryLight: '#FFE9E6', bg: '#fff' };

function Pill({ label, on, onPress, t }: { label: string; on: boolean; onPress: () => void; t: Theme }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: on ? t.primary : t.line, backgroundColor: on ? t.primaryLight : t.bg }}>
      <Text style={{ color: on ? t.primary : t.ink2, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function TransitInputs({
  lines, onLines, draft, theme = defaultTheme, hideLines = false,
}: {
  lines: string[]; onLines: (next: string[]) => void; draft: ReturnType<typeof useCommuteDraft>; theme?: Theme; hideLines?: boolean;
}) {
  const t = theme;
  const toggle = (l: string) => onLines(lines.includes(l) ? lines.filter((x) => x !== l) : [...lines, l]);
  const label = { color: t.ink, fontWeight: '700' as const, fontSize: 14 };
  return (
    <View style={{ gap: 14 }} accessibilityLabel="Transit preferences">
      {hideLines ? null : <View style={{ gap: 8 }}>
        <Text style={label}>Train lines you want to be near (optional)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PICKABLE_LINES.map((l) => (
            <Pressable key={l} onPress={() => toggle(l)} accessibilityRole="button" accessibilityLabel={`${l} train`} accessibilityState={{ selected: lines.includes(l) }}
              style={{ opacity: lines.includes(l) ? 1 : 0.45, borderWidth: 2, borderColor: lines.includes(l) ? t.ink : 'transparent', borderRadius: 999, padding: 1 }}>
              <SubwayLineBadge line={l} />
            </Pressable>
          ))}
        </View>
      </View>}
      <View style={{ gap: 8 }}>
        <Text style={label}>Longest walk to a train (optional)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {WALK_OPTIONS.map((m) => <Pill key={m} t={t} label={`${m} min`} on={draft.maxWalk === m} onPress={() => draft.setMaxWalk(draft.maxWalk === m ? null : m)} />)}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={label}>Where do you work or study? (optional)</Text>
        <TextInput
          value={draft.text} onChangeText={draft.setText}
          placeholder="A neighborhood, a station, or an address"
          placeholderTextColor="#9A9AA5"
          accessibilityLabel="Where do you work or study"
          style={{ borderWidth: 1, borderColor: t.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: t.ink, backgroundColor: t.bg, fontSize: 15 }}
        />
        <Text style={{ color: t.ink2, fontSize: 12 }}>{COMMUTE_PRIVACY_LINE}</Text>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={label}>Longest commute you want (optional)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {COMMUTE_OPTIONS.map((m) => <Pill key={m} t={t} label={`${m} min`} on={draft.maxCommute === m} onPress={() => draft.setMaxCommute(draft.maxCommute === m ? null : m)} />)}
        </View>
      </View>
      {!draft.loaded ? <ActivityIndicator /> : null}
    </View>
  );
}
