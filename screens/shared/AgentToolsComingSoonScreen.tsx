import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';

/**
 * Preview placeholder for the agent tools that are not ready yet (agent dashboard, group pipeline/detail,
 * revenue, agent settings). They depend on data (agent_group_completions, migration 0960) that is not live,
 * so the preview routes them here instead of showing error states. Every button goes to a working screen.
 */
export function AgentToolsComingSoonScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // Company revenue (WebCompanyRevenue) also lands here: it showed hardcoded mock revenue numbers.
  const isCompany = String(route?.name || '').startsWith('WebCompany');
  // WebCompanyAIPair showed hardcoded sample groups; also hidden here.
  const companyTool = route?.name === 'WebCompanyAIPair' ? 'AI Pair' : route?.name === 'WebCompanyGroupInvite' ? 'Group invites' : 'Company revenue';
  const companyBody = route?.name === 'WebCompanyAIPair'
    ? "AI Pair is still being finished and isn't part of this preview. Your listings and team are available in the meantime."
    : route?.name === 'WebCompanyGroupInvite'
    ? "Group invites are still being finished and aren't part of this preview. Your listings and team are available in the meantime."
    : "Revenue reporting is still being finished and isn't part of this preview. Your listings and team are available in the meantime.";
  const { theme } = useTheme();
  const isWeb = Platform.OS === 'web';

  const go = (name: string) => {
    try { navigation.navigate(name as never); } catch { /* route not in this navigator */ }
  };
  const back = () => {
    try {
      if (navigation.canGoBack?.()) { navigation.goBack(); return; }
    } catch { /* fall through */ }
    go(isWeb ? 'WebAgentBrowseRenters' : 'BrowseRenters');
  };

  const actions: { label: string; icon: string; route: string; primary?: boolean }[] = isCompany
    ? [
        { label: 'My listings', icon: 'home', route: 'WebCompanyListings', primary: true },
        { label: 'Team', icon: 'user-plus', route: 'WebCompanyTeam' },
      ]
    : isWeb
    ? [
        { label: 'Browse renters', icon: 'users', route: 'WebAgentBrowseRenters', primary: true },
        { label: 'Messages', icon: 'message-circle', route: 'WebAgentChat' },
      ]
    : [{ label: 'Browse renters', icon: 'users', route: 'BrowseRenters', primary: true }];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.backgroundRoot }}
      contentContainerStyle={styles.wrap}
      accessibilityLabel={isCompany ? `${companyTool} is coming soon` : 'Agent tools are coming soon'}
    >
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={[styles.iconWrap, { backgroundColor: theme.surface2 }]}>
          <Feather name="briefcase" size={28} color={theme.primary} />
        </View>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          {isCompany ? `${companyTool} is coming soon` : 'Agent tools are coming soon'}
        </Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          {isCompany
            ? companyBody
            : "The agent dashboard, group pipeline, revenue and agent settings are still being finished and aren't part of this preview. You can still browse renters and message them in the meantime."}
        </Text>
        <View style={styles.actions}>
          {actions.map((a) => (
            <Pressable
              key={a.route}
              onPress={() => go(a.route)}
              accessibilityRole="button"
              style={[
                styles.btn,
                a.primary
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: 'transparent', borderColor: theme.border },
              ]}
            >
              <Feather name={a.icon as any} size={16} color={a.primary ? theme.buttonText : theme.text} />
              <Text style={[styles.btnText, { color: a.primary ? theme.buttonText : theme.text }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={back} accessibilityRole="link" style={styles.backLink}>
          <Text style={[styles.backText, { color: theme.textSecondary }]}>Go back</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

export default AgentToolsComingSoonScreen;

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 520, borderWidth: 1, borderRadius: 16, padding: 28, alignItems: 'center', gap: 14 },
  iconWrap: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 6 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, borderWidth: 1 },
  btnText: { fontSize: 15, fontWeight: '600' },
  backLink: { paddingVertical: 6 },
  backText: { fontSize: 14, textDecorationLine: 'underline' },
});
