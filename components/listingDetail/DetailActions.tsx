import { SuperStarIcon } from '../superMessage/SuperStarIcon';
import React from 'react';
import { SaveHeartIcon } from '../ui/SaveHeartIcon';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PiBadge } from '../ui/PiBadge';
import { APT_D3 as D3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, TAP, ripple } from './BatchPrimitives';

/** Compact amber Ask Pi pill for signed-out viewers. */
export function AskPiPill({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={st.ask} android_ripple={ripple} accessibilityRole="button" accessibilityLabel="Ask Pi about this listing" testID="ask-pi">
      <PiBadge size={28} />
      <Text style={st.askText}>Ask Pi</Text>
    </Pressable>
  );
}

export interface RailAction { key: string; label: string; icon: string; onPress: () => void; active?: boolean; disabled?: boolean; testID?: string }

/** Focused desktop rail: one primary CTA and a quiet row of text buttons. */
export function FocusedRail({ primaryLabel, onPrimary, actions, children }: { primaryLabel: string; onPrimary: () => void; actions: RailAction[]; children?: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={onPrimary} style={st.cta} accessibilityRole="button" accessibilityLabel={primaryLabel} testID="request-tour">
        <Text style={st.ctaText}>{primaryLabel}</Text>
      </Pressable>
      <View style={st.row} testID="secondary-actions">
        {actions.map((a) => (
          <Pressable key={a.key} onPress={a.onPress} disabled={a.disabled} style={st.q} accessibilityRole="button" accessibilityLabel={a.label} accessibilityState={{ selected: !!a.active, disabled: !!a.disabled }} testID={a.testID}>
            {a.key === 'super' ? <SuperStarIcon size={16} /> : a.key === 'save' ? <SaveHeartIcon saved={!!a.active} size={16} color={D3.ink} /> : <BatchIcon name={a.icon} size={16} color={a.active ? D3.link : D3.ink} fill={a.active ? D3.link : 'none'} />}
            <Text style={[st.qText, a.active && { color: D3.link }]} numberOfLines={1}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  ask: { alignSelf: 'flex-start', marginVertical: 12, minHeight: TAP, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  askText: { fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#C62F28' },
  cta: { minHeight: 52, borderRadius: 12, backgroundColor: D3.coral, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  ctaText: { ...BODY, fontSize: 16, fontWeight: '800', color: '#111111' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 4 },
  q: { flexGrow: 1, minHeight: TAP, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4, borderRadius: 10 },
  qText: { ...BODY, fontSize: 14, fontWeight: '700', color: D3.ink },
});
