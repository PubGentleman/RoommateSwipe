/**
 * Redesign Batch 8 (Dec 31 2026) shared D3 primitives for Settings subpages, Plans and Manage subscription.
 * Tokens from batch-8 spec: canvas #F2F3F5, white 16px cards, ink #111111, toggles #111111 on / #D1D5DB off,
 * coral #FF5A4A with #111111 ink, links #C62F28, 14px text floor, 44px tap targets. No amber.
 */
import React from 'react';
import { View, Text, Pressable, Switch, StyleSheet, Platform, useWindowDimensions, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { WebPage } from '../../screens/web/_shell';

export const B8 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  muted: '#5F6368',
  secondary: '#4B5563',
  coral: '#FF5A4A',
  tint: '#FFF1EF',
  link: '#C62F28',
  line: 'rgba(17,17,17,0.08)',
  lineStrong: 'rgba(17,17,17,0.16)',
  okBg: '#E8F6EE',
  okInk: '#146C3C',
  toggleOff: '#D1D5DB',
} as const;

export const BETA_LINE = "Free during beta. You won't be charged.";
export const BETA_PILL = 'Free during beta · Coming soon';
export const FREE_TO_START = 'Free to start for hosts and renters.';

export const DISPLAY = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : ({ fontFamily: 'PlusJakartaSans-Bold' } as any);
export const BODY = Platform.OS === 'web'
  ? ({ fontFamily: 'Inter, system-ui, sans-serif' } as any)
  : ({ fontFamily: 'Inter-Regular' } as any);

export function useB8Wide() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 1024;
}

/** Page frame: web uses the shared WebPage shell (sidebar + top bar); native uses a back header. */
export function B8Page({ title, children, back, testID }: { title: string; children: React.ReactNode; back?: { web: string; native: string }; testID?: string }) {
  const navigation = useNavigation<any>();
  const wide = useB8Wide();
  const goBack = () => {
    try {
      if (navigation.canGoBack?.()) navigation.goBack();
      else navigation.navigate((Platform.OS === 'web' ? back?.web : back?.native) ?? (Platform.OS === 'web' ? 'WebSettings' : 'Settings') as any);
    } catch { /* no-op */ }
  };
  if (Platform.OS === 'web') {
    return (
      <WebPage bg={B8.canvas}>
        <ScrollView style={{ flex: 1, backgroundColor: B8.canvas }} contentContainerStyle={[st.page, wide ? st.pageWide : null]} testID={testID}>
          {wide ? <Text style={[st.h1, DISPLAY]} accessibilityRole="header">{title}</Text> : (
            <View style={st.mobileTitleRow}>
              <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" style={st.iconBtn} testID="b8-back">
                <Feather name="arrow-left" size={20} color={B8.ink} />
              </Pressable>
              <Text style={[st.mobileTitle, DISPLAY]} accessibilityRole="header">{title}</Text>
            </View>
          )}
          {children}
        </ScrollView>
      </WebPage>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: B8.canvas }} testID={testID}>
      <View style={st.nativeHeader}>
        <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" style={st.iconBtn} testID="b8-back">
          <Feather name="arrow-left" size={20} color={B8.ink} />
        </Pressable>
        <Text style={[st.mobileTitle, DISPLAY]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={[st.page, { paddingBottom: 120 }]}>{children}</ScrollView>
    </View>
  );
}

export function B8Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: number }) {
  const wide = useB8Wide();
  const items = React.Children.toArray(children);
  if (!wide || cols < 2) return <View style={{ gap: 16 }}>{items}</View>;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
      {items.map((c, i) => <View key={i} style={{ flexGrow: 1, flexBasis: cols === 4 ? '22%' : '46%', minWidth: cols === 4 ? 220 : 320 }}>{c}</View>)}
    </View>
  );
}

export function B8Card({ children, title, right, testID, style }: { children?: React.ReactNode; title?: string; right?: React.ReactNode; testID?: string; style?: any }) {
  return (
    <View style={[st.card, style]} testID={testID}>
      {title || right ? (
        <View style={st.cardHead}>
          {title ? <Text style={[st.h2, DISPLAY]} accessibilityRole="header">{title}</Text> : <View />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function B8Divider() { return <View style={st.divider} />; }

export function B8Text({ children, muted, style, testID }: { children: React.ReactNode; muted?: boolean; style?: any; testID?: string }) {
  return <Text testID={testID} style={[st.body, muted && { color: B8.muted }, BODY, style]}>{children}</Text>;
}

export function B8ToggleRow({ title, sub, value, onChange, disabled, testID, last }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID?: string; last?: boolean }) {
  return (
    <>
      <View style={st.rowBetween}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[st.rowTitle, BODY]}>{title}</Text>
          {sub ? <Text style={[st.rowSub, BODY]}>{sub}</Text> : null}
        </View>
        <View style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Switch
            value={value}
            onValueChange={onChange}
            disabled={disabled}
            trackColor={{ false: B8.toggleOff, true: B8.ink }}
            thumbColor="#FFFFFF"
            ios_backgroundColor={B8.toggleOff}
            {...({ activeThumbColor: '#FFFFFF' } as any)}
            accessibilityLabel={title}
            testID={testID}
          />
        </View>
      </View>
      {last ? null : <B8Divider />}
    </>
  );
}

export function B8LinkRow({ title, sub, action, onPress, testID, last, destructive }: { title: string; sub?: string; action?: string; onPress: () => void; testID?: string; last?: boolean; destructive?: boolean }) {
  return (
    <>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={action ? title + ', ' + action : title} testID={testID} style={st.rowBetween}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[st.rowTitle, BODY, destructive && { color: B8.link }]}>{title}</Text>
          {sub ? <Text style={[st.rowSub, BODY]}>{sub}</Text> : null}
        </View>
        <Text style={[st.linkTxt, BODY, destructive && { color: B8.link }]}>{action ? action + ' ›' : '›'}</Text>
      </Pressable>
      {last ? null : <B8Divider />}
    </>
  );
}

export function B8Button({ label, onPress, variant = 'outline', disabled, testID, style }: { label: string; onPress?: () => void; variant?: 'outline' | 'coral' | 'disabled'; disabled?: boolean; testID?: string; style?: any }) {
  const off = disabled || variant === 'disabled';
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={label}
      testID={testID}
      style={[st.btn, variant === 'coral' && !off ? st.btnCoral : st.btnOutline, off && st.btnDisabled, style]}
    >
      <Text style={[st.btnText, BODY, off && { color: B8.muted }]}>{label}</Text>
    </Pressable>
  );
}

export function B8Pill({ label, tone = 'tint', testID }: { label: string; tone?: 'tint' | 'ok' | 'neutral' | 'coral'; testID?: string }) {
  const bg = tone === 'ok' ? B8.okBg : tone === 'coral' ? B8.coral : tone === 'neutral' ? B8.canvas : B8.tint;
  const fg = tone === 'ok' ? B8.okInk : B8.ink;
  return (
    <View style={[st.pill, { backgroundColor: bg }]} testID={testID}>
      <Text style={[st.pillText, { color: fg }, BODY]}>{label}</Text>
    </View>
  );
}

export function B8Notice({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View style={st.notice} testID={testID}>
      <Text style={[st.noticeText, BODY]}>{children}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: 16, gap: 16, width: '100%', maxWidth: 1140, alignSelf: 'center', paddingBottom: 96 },
  pageWide: { padding: 28 },
  h1: { fontSize: 30, lineHeight: 38, fontWeight: '800', color: B8.ink, letterSpacing: -0.6 },
  mobileTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mobileTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: B8.ink, flex: 1 },
  nativeHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: Platform.OS === 'ios' ? 52 : 12, paddingBottom: 8, backgroundColor: B8.card, borderBottomWidth: 1, borderBottomColor: B8.line },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  card: { backgroundColor: B8.card, borderRadius: 16, borderWidth: 1, borderColor: B8.line, padding: 18, gap: 4 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6, flexWrap: 'wrap' },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: B8.ink },
  divider: { height: 1, backgroundColor: B8.line, marginVertical: 4 },
  body: { fontSize: 14, lineHeight: 20, color: B8.ink },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, paddingVertical: 6 },
  rowTitle: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: B8.ink },
  rowSub: { fontSize: 14, lineHeight: 20, color: B8.muted, marginTop: 2 },
  linkTxt: { fontSize: 14, fontWeight: '600', color: B8.link },
  btn: { minHeight: 44, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  btnOutline: { borderWidth: 1.5, borderColor: B8.ink, backgroundColor: B8.card },
  btnCoral: { backgroundColor: B8.coral },
  btnDisabled: { borderWidth: 1.5, borderColor: B8.lineStrong, backgroundColor: B8.canvas },
  btnText: { fontSize: 15, fontWeight: '700', color: B8.ink, textAlign: 'center' },
  pill: { paddingHorizontal: 10, minHeight: 26, borderRadius: 999, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  pillText: { fontSize: 14, fontWeight: '700' },
  notice: { backgroundColor: B8.tint, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: 'rgba(255,90,74,0.25)' },
  noticeText: { fontSize: 14, lineHeight: 20, color: B8.ink, fontWeight: '600' },
});
