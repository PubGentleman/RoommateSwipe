/**
 * Web first-session profile completion popup (parity with native RoommatesScreen checkFirstSessionPrompt).
 * Shown on the web Roommates screen to an onboarded renter whose profile is 50% complete or less.
 */
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import {
  PROFILE_PROMPT_DISMISS_KEY,
  PROFILE_PROMPT_KEY,
  shouldShowFirstSessionPrompt,
} from '../../utils/webMatchingPrompts';
import { isQuickMatchPromptActive, subscribeQuickMatchPrompt } from '../../utils/quickMatchQuestions';

const CORAL = '#FF5A4A';

export function WebProfileCompletionPrompt() {
  const { user } = useAuth() as any;
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 768;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    // Let the quick match question pop-up decide first so the two never stack.
    const timer = setTimeout(async () => {
      try {
        const [seen, dismissedDate] = await Promise.all([
          AsyncStorage.getItem(PROFILE_PROMPT_KEY),
          AsyncStorage.getItem(PROFILE_PROMPT_DISMISS_KEY),
        ]);
        if (cancelled) return;
        if (shouldShowFirstSessionPrompt({ user, seen, dismissedDate, quickMatchActive: isQuickMatchPromptActive() })) {
          setVisible(true);
        }
      } catch { /* ignore */ }
    }, 2600);
    const unsub = subscribeQuickMatchPrompt(() => {
      if (isQuickMatchPromptActive()) setVisible(false);
    });
    return () => { cancelled = true; clearTimeout(timer); unsub(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const dismiss = async () => {
    setVisible(false);
    try { await AsyncStorage.setItem(PROFILE_PROMPT_DISMISS_KEY, new Date().toISOString()); } catch { /* ignore */ }
  };

  const start = async () => {
    setVisible(false);
    try { await AsyncStorage.setItem(PROFILE_PROMPT_KEY, 'true'); } catch { /* ignore */ }
    try { navigation.navigate('WebProfileQuestionnaire' as any); } catch { /* no-op */ }
  };

  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
      <View style={[st.overlay, desktop ? null : st.overlaySheet]}>
        <View style={[st.card, desktop ? st.cardDesktop : st.cardSheet]} testID="web-first-session-prompt" accessibilityViewIsModal>
          <Pressable style={st.closeBtn} onPress={dismiss} accessibilityRole="button" accessibilityLabel="Close" testID="web-first-session-close">
            <Feather name="x" size={18} color="#111111" />
          </Pressable>
          <View style={st.iconWrap}>
            <Feather name="user-check" size={32} color={CORAL} />
          </View>
          <Text style={st.title}>Let's set up your profile</Text>
          <Text style={st.sub}>A complete profile helps us find your best matches. It only takes a minute.</Text>
          <Pressable style={st.primary} onPress={start} accessibilityRole="button" testID="web-first-session-start">
            <Text style={st.primaryText}>Get started</Text>
            <Feather name="arrow-right" size={16} color="#FFFFFF" />
          </Pressable>
          <Pressable onPress={dismiss} accessibilityRole="button" testID="web-first-session-later">
            <Text style={st.later}>Maybe later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  overlaySheet: { justifyContent: 'flex-end', padding: 0 },
  card: { backgroundColor: '#FFFFFF', padding: 28, alignItems: 'center' },
  cardDesktop: { borderRadius: 20, width: '100%' as any, maxWidth: 420 },
  cardSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, width: '100%' as any, paddingBottom: 36 },
  closeBtn: { position: 'absolute', top: 12, right: 12, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F3F5' },
  iconWrap: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center', marginBottom: 16, marginTop: 8 },
  title: { fontSize: 20, fontWeight: '800', color: '#111111', textAlign: 'center' },
  sub: { fontSize: 14, color: '#4A4F55', textAlign: 'center', marginTop: 8, lineHeight: 20 },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: CORAL, borderRadius: 14, paddingVertical: 14, width: '100%' as any, marginTop: 22 },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  later: { color: '#4A4F55', fontSize: 14, fontWeight: '600', marginTop: 14 },
});

export default WebProfileCompletionPrompt;
