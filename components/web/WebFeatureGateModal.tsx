/**
 * Web action-triggered profile completion gate (parity with native components/FeatureGateModal.tsx).
 * Uses the same utils/profileGate.ts rules (getProfileGateStatus / getItemsForTier) via evaluateProfileGate.
 */
import React, { useCallback, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import { TIER_INFO, type ProfileTier } from '../../utils/profileGate';
import { evaluateProfileGate, type GatedAction } from '../../utils/webMatchingPrompts';

const CORAL = '#FF5A4A';

export interface WebFeatureGateModalProps {
  visible: boolean;
  onClose: () => void;
  onCompleteProfile: () => void;
  featureName: string;
  requiredTier: ProfileTier;
  currentTier: ProfileTier;
  nextItems: string[];
}

export function WebFeatureGateModal({ visible, onClose, onCompleteProfile, featureName, requiredTier, currentTier, nextItems }: WebFeatureGateModalProps) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 768;
  const requiredInfo = TIER_INFO[requiredTier];
  const currentInfo = TIER_INFO[currentTier];
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[st.overlay, desktop ? null : st.overlaySheet]}>
        <View style={[st.sheet, desktop ? st.sheetDesktop : null]} testID="web-feature-gate-modal" accessibilityViewIsModal>
          {!desktop ? <View style={st.handle} /> : null}
          <View style={[st.lockCircle, { borderColor: requiredInfo.color + '40' }]}>
            <Feather name="lock" size={26} color={requiredInfo.color} />
          </View>
          <Text style={st.title}>Unlock {featureName}</Text>
          <Text style={st.subtitle}>
            This feature requires <Text style={{ color: requiredInfo.color, fontWeight: '700' }}>{requiredInfo.label}</Text> tier
          </Text>
          <View style={st.tierRow}>
            <Text style={st.tierLabel}>Your level:</Text>
            <View style={[st.tierBadge, { backgroundColor: currentInfo.color + '15' }]}>
              <Feather name={currentInfo.icon} size={13} color={currentInfo.color} />
              <Text style={[st.tierBadgeText, { color: currentInfo.color }]}>{currentInfo.label}</Text>
            </View>
          </View>
          {nextItems.length ? <Text style={st.toDoTitle}>Complete to unlock:</Text> : null}
          {nextItems.map((item, i) => (
            <View key={i} style={st.todoItem}>
              <View style={st.todoCircle}><Text style={st.todoNumber}>{i + 1}</Text></View>
              <Text style={st.todoText}>{item}</Text>
            </View>
          ))}
          <Pressable style={st.completeBtn} onPress={onCompleteProfile} accessibilityRole="button" testID="web-feature-gate-complete">
            <Text style={st.completeBtnText}>Complete Your Profile</Text>
            <Feather name="arrow-right" size={16} color="#FFFFFF" />
          </Pressable>
          <Pressable onPress={onClose} accessibilityRole="button" testID="web-feature-gate-later">
            <Text style={st.laterText}>Maybe later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

type GateState = { feature: string; requiredTier: ProfileTier; currentTier: ProfileTier; nextItems: string[] } | null;

/** Hook for web screens: call guard(action) before a gated action; render {gateModal}. */
export function useWebProfileGate() {
  const { user } = useAuth() as any;
  const navigation = useNavigation<any>();
  const [gate, setGate] = useState<GateState>(null);

  /** Returns true when the action may proceed; otherwise opens the completion modal. */
  const guard = useCallback((action: GatedAction): boolean => {
    const d = evaluateProfileGate(user, action);
    if (!d.blocked) return true;
    setGate({ feature: d.feature, requiredTier: d.requiredTier, currentTier: d.currentTier, nextItems: d.nextItems });
    return false;
  }, [user]);

  const gateModal = gate ? (
    <WebFeatureGateModal
      visible
      onClose={() => setGate(null)}
      onCompleteProfile={() => {
        setGate(null);
        try { navigation.navigate('WebProfileQuestionnaire' as any); } catch { /* no-op */ }
      }}
      featureName={gate.feature}
      requiredTier={gate.requiredTier}
      currentTier={gate.currentTier}
      nextItems={gate.nextItems}
    />
  ) : null;

  return { guard, gateModal };
}

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  overlaySheet: { justifyContent: 'flex-end', padding: 0 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 36, alignItems: 'center', width: '100%' as any },
  sheetDesktop: { borderRadius: 20, maxWidth: 440, paddingBottom: 24 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#D1D5DB', marginBottom: 18 },
  lockCircle: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F3F5', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: '#111111', marginBottom: 6 },
  subtitle: { fontSize: 14, color: '#4A4F55', textAlign: 'center', marginBottom: 18, lineHeight: 20 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  tierLabel: { fontSize: 13, color: '#4A4F55' },
  tierBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  tierBadgeText: { fontSize: 13, fontWeight: '700' },
  toDoTitle: { fontSize: 14, fontWeight: '700', color: '#111111', alignSelf: 'flex-start', marginBottom: 12 },
  todoItem: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%' as any, marginBottom: 10 },
  todoCircle: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  todoNumber: { fontSize: 11, fontWeight: '700', color: CORAL },
  todoText: { fontSize: 14, color: '#4A4F55', flex: 1 },
  completeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: CORAL, borderRadius: 14, paddingVertical: 14, width: '100%' as any, marginTop: 18 },
  completeBtnText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  laterText: { fontSize: 13, color: '#4A4F55', marginTop: 14 },
});

export default WebFeatureGateModal;
