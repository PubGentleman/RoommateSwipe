import React from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { B5, B5H1, B5SubHeader, useB5Desktop } from './Batch5UI';
import { WebToastHost } from '../../WebToastHost';
import { WebConfirmHost } from '../../WebConfirmHost';

let WebPageRef: any = null;
function getWebPage() {
  if (!WebPageRef) WebPageRef = require('../../../screens/web/_shell').WebPage;
  return WebPageRef;
}

/**
 * Batch 5 page frame.
 * - Web desktop (>=1024): existing app shell (sidebar + top bar) + 24px/800 title, 28px body padding, max 1120.
 * - Web mobile: existing mobile header / tab bar from the shell + 56px sub-header (when subTitle) + 16px page padding.
 * - Native: 56px sub-header + 16px page padding on the #F2F3F5 canvas.
 */
export function B5Page({ title, subTitle, mobileTitle, desktopTitle, children, testID, scroll = true }: {
  title?: string;
  subTitle?: string;
  mobileTitle?: string;
  desktopTitle?: string;
  children: React.ReactNode;
  testID?: string;
  scroll?: boolean;
}) {
  const navigation = useNavigation<any>();
  const desktop = useB5Desktop();
  const { width } = useWindowDimensions();
  const narrow = width <= 320;
  const back = () => {
    try {
      if (navigation.canGoBack()) { navigation.goBack(); return; }
    } catch { /* fall through */ }
    try { navigation.navigate(Platform.OS === 'web' ? 'WebGroups' : 'GroupsList'); } catch { /* no-op */ }
  };
  const sub = subTitle ?? mobileTitle ?? title;
  const desk = desktopTitle ?? title;
  const body = (
    <View style={{ flex: 1, backgroundColor: B5.bg }} testID={testID}>
      {!desktop && sub ? <B5SubHeader title={sub} onBack={back} /> : null}
      <ScrollView
        style={{ flex: 1, backgroundColor: B5.bg }}
        contentContainerStyle={desktop ? s.dBody : [s.page, narrow && s.pageNarrow]}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={scroll}
      >
        {desktop && desk ? <B5H1 style={{ marginBottom: 18 }}>{desk}</B5H1> : null}
        {children}
      </ScrollView>
      {Platform.OS !== 'web' ? <><WebToastHost /><WebConfirmHost /></> : null}
    </View>
  );
  if (Platform.OS === 'web') {
    const WebPage = getWebPage();
    return <WebPage bg={B5.bg}>{body}</WebPage>;
  }
  return body;
}

/** Two-column desktop grid (1.15fr / 0.85fr, 24px gap). Stacks on mobile. */
export function B5TwoCol({ left, right, style }: { left: React.ReactNode; right: React.ReactNode; style?: any }) {
  const desktop = useB5Desktop();
  if (!desktop) return <View style={[{ gap: 14 }, style]}>{left}{right}</View>;
  return (
    <View style={[{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }, style]}>
      <View style={{ flex: 1.15, minWidth: 0, gap: 16 }}>{left}</View>
      <View style={{ flex: 0.85, minWidth: 0, gap: 16 }}>{right}</View>
    </View>
  );
}

/** Equal two-column card grid on desktop, single column on mobile. */
export function B5CardGrid({ children, style }: { children: React.ReactNode; style?: any }) {
  const desktop = useB5Desktop();
  const items = React.Children.toArray(children);
  if (!desktop) return <View style={[{ gap: 14 }, style]}>{items}</View>;
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }, style]}>
      {items.map((c, i) => <View key={i} style={{ flexBasis: '48%', flexGrow: 1, minWidth: 0, maxWidth: '100%' }}>{c}</View>)}
    </View>
  );
}

export function B5Stack({ children, gap = 14, style }: { children: React.ReactNode; gap?: number; style?: any }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

const s = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 32 },
  pageNarrow: { padding: 12, gap: 12, paddingBottom: 32 },
  dBody: { padding: 28, width: '100%', maxWidth: 1120, gap: 0, paddingBottom: 48 },
});
