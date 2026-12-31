import { useNativeInviteHeader } from '../../components/NativeRenterChrome';
/** CTO-66: page frame for boost screens on web (WebPage + back/title) and a plain frame on native. */
import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inviteLayout } from '../../utils/inviteShareLinks';
import { GLASS_LABELED, glassScrollPadding } from '../../components/navigation/glassTabBarLayout';
import { InviteOverlayContext } from '../../components/boost/inviteOverlay';
import { INVITE_COPY } from '../../constants/boostDraftStrings';
import { heading, DISPLAY_INVITE, InviteWebStyles } from '../../components/boost/InviteKit';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { WebPage } from './_shell';
import { BODY, DISPLAY, T, useBoostLayout } from '../../components/boost/BoostKit';

export function BoostWebFrame({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const navigation = useNavigation<any>();
  const { desktop } = useBoostLayout();
  const body = (
    <ScrollView style={{ flex: 1, backgroundColor: T.canvas }} contentContainerStyle={{ padding: desktop ? 28 : 16, paddingBottom: 96 }} testID={testID}>
      <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate((Platform.OS === 'web' ? 'WebProfile' : 'ProfileMain') as never); } catch { /* */ } }}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 }}
          >
            <Feather name="arrow-left" size={22} color={T.ink} />
          </Pressable>
          <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 22, lineHeight: 28, color: T.ink }]}>{title}</Text>
        </View>
        {children}
      </View>
    </ScrollView>
  );
  return Platform.OS === 'web' ? <WebPage bg={T.canvas}>{body}</WebPage> : body;
}

/** Invite friends only: other boost screens keep the shared frame above. */
export function InviteFriendsFrame({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const navigation = useNavigation<any>();
  useNativeInviteHeader();
  const [overlay, setOverlay] = useState<React.ReactNode>(null);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const layout = inviteLayout(width);
  // The web tab bar uses the CSS safe area, which the safe-area hook does not always report.
  const bottomPadding: any = layout.wide ? 32 : Platform.OS === 'web'
    ? `calc(${GLASS_LABELED.height + GLASS_LABELED.contentGap}px + max(${GLASS_LABELED.minBottom}px, ${Math.max(0, insets.bottom)}px, env(safe-area-inset-bottom, 0px)))`
    : glassScrollPadding(insets.bottom);
  const body = (
    <ScrollView
      style={{ flex: 1, backgroundColor: T.canvas }}
      contentContainerStyle={{
        paddingTop: layout.wide ? 24 : Platform.OS === 'web' && width < 768 ? 20 : 8,
        paddingHorizontal: layout.side,
        paddingBottom: bottomPadding,
        width: '100%',
        maxWidth: layout.maxWidth,
        alignSelf: 'center',
      }}
      testID={testID}
    >
      <InviteWebStyles />
      <View style={{ gap: layout.wide ? 18 : 12, width: '100%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -10, minHeight: layout.wide ? 52 : 48 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={INVITE_COPY.a11yBack}
            {...(Platform.OS === 'web' ? ({ dataSet: { inviteControl: 'plain' } } as any) : {})}
            onPress={() => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate((Platform.OS === 'web' ? 'WebProfile' : 'ProfileMain') as never); } catch { /* */ } }}
            style={{ width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' }}
          >
            <Feather name="arrow-left" size={20} color={T.ink} />
          </Pressable>
          <Text {...heading(1)} style={[DISPLAY_INVITE, {
            flexShrink: 1, color: T.ink,
            fontSize: layout.wide ? 36 : layout.narrow ? 22 : 24,
            lineHeight: layout.wide ? 42 : layout.narrow ? 28 : 30,
          }]}>{title}</Text>
        </View>
        {children}
      </View>
    </ScrollView>
  );
  const wrapped = (
    <InviteOverlayContext.Provider value={setOverlay}>
      <View style={{ flex: 1 }}>
        {body}
        {overlay}
      </View>
    </InviteOverlayContext.Provider>
  );
  return Platform.OS === 'web' ? <WebPage bg={T.canvas}>{wrapped}</WebPage> : wrapped;
}
