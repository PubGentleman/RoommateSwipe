import React, { useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet, Linking, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { handleLegalBack } from '../../navigation/legalHeaderOptions';
import { FAQ_SECTIONS } from '../web/marketing/WebFAQScreen';

/** Native Help / FAQ. Uses the same questions and answers as the web FAQ. */
export default function HelpFaqScreen({ navigation }: { navigation: any }) {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useTheme();
  const auth: any = useAuth();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>('General-0');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const bg = theme.backgroundRoot || theme.background || (isDark ? '#111111' : '#FFFFFF');
  const card = theme.card || (isDark ? '#1A1A1A' : '#FFFFFF');
  const line = isDark ? '#333333' : '#E5E7EB';

  const contactSupport = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { findOrCreateSupportThread, SUPPORT_USER_ID } = await import('../../services/supportChatService');
      const threadId = await findOrCreateSupportThread(auth?.user?.id || '');
      const params = {
        screen: 'SupportChat',
        params: {
          conversationId: 'conv_' + threadId,
          matchId: threadId,
          isSupportChat: true,
          otherUser: { id: SUPPORT_USER_ID, name: 'Rhome Support', photos: [] },
        },
      };
      navigation.popTo('Main', { screen: 'Profile', params });
    } catch {
      Alert.alert('Unable to open support chat', 'You can still email us at support@rhomeapp.io.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Email support', onPress: () => { void Linking.openURL('mailto:support@rhomeapp.io'); } },
      ]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const q = query.trim().toLowerCase();
  const sections = FAQ_SECTIONS
    .map((section) => ({
      ...section,
      items: section.items
        .map((item, index) => ({ ...item, id: section.title + '-' + index }))
        .filter((item) => !q || (item.q + ' ' + item.a).toLowerCase().includes(q)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <View style={[styles.root, { backgroundColor: bg, paddingTop: insets.top }]} testID="native-help-faq">
      <View style={[styles.header, { borderBottomColor: line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" testID="help-faq-back" onPress={() => { handleLegalBack(navigation); }} style={styles.back}>
          <Feather name="chevron-left" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1} ellipsizeMode="tail">Help / FAQ</Text>
        <View style={styles.back} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={[styles.heading, { color: theme.text }]} textBreakStrategy="simple">Frequently Asked Questions</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search FAQ..."
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Search FAQ"
          style={[styles.search, { color: theme.text, backgroundColor: card, borderColor: line }]}
        />
        {sections.map((section) => (
          <View key={section.title} style={{ gap: 8 }}>
            <Text style={[styles.section, { color: theme.text }]}>{section.title}</Text>
            {section.items.map((item) => {
              const expanded = !!q || open === item.id;
              return (
                <View key={item.id} style={[styles.card, { backgroundColor: card, borderColor: line }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    onPress={() => setOpen(open === item.id ? null : item.id)}
                    style={styles.question}
                  >
                    <Text style={{ flex: 1, minWidth: 0, color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: '600' }} textBreakStrategy="simple">{item.q}</Text>
                    <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
                  </Pressable>
                  {expanded ? (
                    <Text style={{ paddingHorizontal: 16, paddingBottom: 16, color: theme.textSecondary, fontSize: 15, lineHeight: 22 }} textBreakStrategy="simple">{item.a}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
        {sections.length === 0 ? <Text style={{ color: theme.textSecondary, fontSize: 15 }}>No questions match your search.</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={() => { void contactSupport(); }}
          testID="help-faq-contact-support"
          style={[styles.support, busy ? { opacity: 0.6 } : null]}
        >
          <Text style={{ color: '#111111', fontSize: 16, fontWeight: '700' }}>{busy ? 'Opening support chat…' : 'Contact Support'}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 56, borderBottomWidth: 1 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  content: { padding: 16, gap: 16 },
  heading: { fontSize: 22, fontWeight: '700' },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, fontSize: 16 },
  section: { fontSize: 18, fontWeight: '700', marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  question: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  support: { minHeight: 48, borderRadius: 24, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});
