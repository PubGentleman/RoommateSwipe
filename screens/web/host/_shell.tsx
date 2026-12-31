import { WAVE2_D3 } from '../../../theme/wave2D3';
import { WebToastHost } from '../../../components/WebToastHost';
// The host sidebar (logo image: WebBrandLogo, plus the new panel) is rendered by components/web/SidebarPanel SidebarFrame.
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWebChatKeyboard } from '../../../hooks/useWebChatKeyboard';
import { AA } from '../../../constants/a11yColors';
import { View, Text, Pressable, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { navKeyEnabled } from '../../../constants/noLicenseFlags';
import { HOST_WEB_NAV } from '../../../utils/roleAccess';
import { SidebarFrame, useSidebarInsets } from '../../../components/web/SidebarPanel';

import { palette } from '../../../constants/tokens';
type IconName = React.ComponentProps<typeof Feather>['name'];

export const H = {
  bg: '#FFFFFF',
  bg2: WAVE2_D3.canvas,
  bg3: '#E4E6EB',
  ink: '#111111',
  ink2: '#4B5563',
  ink3: '#4B5563',
  ink4: '#4B5563',
  primary: palette.coral,
  primaryDark: '#C62F28',
  primaryLight: '#FFE9E6',
  secondary: '#4B5563',
  info: '#111111',
  infoLight: '#F2F3F5',
  success: '#166534',
  successLight: '#E7F6EE',
  warning: '#7A4B00',
  warningLight: '#FFF1D6',
  line: 'rgba(17,17,17,0.08)',
  lineLight: '#E4E6EB',
};

export const R = { sm: 12, md: 16, lg: 16, xl: 16, full: 999 };

// Host menu is exactly: My Listings, Inquiries, Messages, Profile (utils/roleAccess HOST_WEB_NAV). Analytics, boosts,
// pricing etc. stay reachable from those pages and by route; they are not top-level menu items.
const NAV_ICONS: Record<string, IconName> = {
  WebHostDashboard: 'grid', WebHostBrowseRenters: 'heart', WebHostInviteGroups: 'users', WebMessages: 'message-circle',
  WebMyListings: 'home', WebHostInquiries: 'inbox', WebProfile: 'user',
};
const NAV: { key: string; icon: IconName; label: string }[] =
  HOST_WEB_NAV.map((it) => ({ key: it.key, icon: NAV_ICONS[it.key], label: it.label }));


// Host sidebar delegates role resolution (resolveAppRole(user)) and logo rendering to components/web/SidebarPanel.
export function HostSidebar({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const items = NAV.filter((it) => navKeyEnabled(it.key)).map((it) => ({ key: it.key, icon: it.icon, label: it.label }));
  return (
    <SidebarFrame
      items={items}
      activeKey={activeKey || route.name}
      onSelect={(key) => { try { navigation.navigate(key as any); } catch { /* no-op */ } }}
    />
  );
}

export function HostShell({
  children, scroll = true, noPadding, bg, activeKey, hideSidebarBelow, focusedChat = false,
  deckHeader = false,
}: {
  children: React.ReactNode;
  deckHeader?: boolean;
  scroll?: boolean;
  noPadding?: boolean;
  bg?: string;
  activeKey?: string;
  /** Hide the fixed 240px sidebar when the window is narrower than this (px). */
  hideSidebarBelow?: number;
  focusedChat?: boolean;
}) {
  const { width: winW } = useWindowDimensions();
  const insets = useSidebarInsets();
  const fullChat = focusedChat && Platform.OS === 'web' && winW < 768;
  const safe = useSafeAreaInsets();
  const keyboard = useWebChatKeyboard(fullChat);
  const showSidebar = Platform.OS === 'web' && !fullChat && !(hideSidebarBelow && winW < hideSidebarBelow);
  const offset = showSidebar ? insets.paddingLeft : 0;
  const content = (
    <View style={[{ flex: 1, backgroundColor: bg || H.bg2 }, !noPadding && { padding: winW < 768 ? 16 : 32, maxWidth: 1200, width: '100%', alignSelf: 'center' }, !noPadding && deckHeader && winW >= 1024 ? { paddingTop: 0 } : null]}>
      {children}
    </View>
  );
  return (
    <View style={[{ flex: 1, paddingLeft: offset, paddingTop: showSidebar ? insets.paddingTop : 0, paddingBottom: 0, backgroundColor: bg || H.bg2 }, fullChat && { minHeight: 0, maxHeight: '100dvh' as any, paddingTop: safe.top, paddingBottom: keyboard || safe.bottom, overflow: 'hidden' }]}>
      {showSidebar ? <HostSidebar activeKey={activeKey} /> : null}
      <WebToastHost />
      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>{content}</ScrollView>
      ) : content}
    </View>
  );
}

export const Card = ({ children, style }: { children: React.ReactNode; style?: any }) => (
  <View style={[{ backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line, padding: 24 }, style]}>
    {children}
  </View>
);

export function Btn({
  label, onPress, variant = 'primary', size = 'md', icon, feather, style, full, disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost';
  size?: 'sm' | 'md';
  icon?: string;
  feather?: any;
  style?: any;
  full?: boolean;
  disabled?: boolean;
}) {
  const padH = size === 'sm' ? 12 : 16;
  const padV = size === 'sm' ? 6 : 10;
  const fontSize = 14;
  const variantBg =
    variant === 'primary' ? { backgroundColor: H.primary, borderColor: H.primary } :
    variant === 'outline' ? { backgroundColor: H.bg, borderColor: H.line } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txt = variant === 'primary' ? AA.onBrand : // AA: white on coral was 2.78:1, dark ink is 6.43:1
    variant === 'outline' ? H.ink : H.ink2;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        minHeight: 44, paddingHorizontal: padH, paddingVertical: padV, borderRadius: 999, borderWidth: 1,
      }, variantBg, full ? { width: '100%' } : null, disabled ? { opacity: 0.5 } : null, style]}
    >
      {feather ? <Feather name={feather} size={fontSize + 2} color={txt} /> : icon ? <Text style={{ fontSize: fontSize + 2, color: txt }}>{icon}</Text> : null}
      <Text style={{ color: txt, fontWeight: '700', fontSize }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  children, variant = 'success',
}: { children: React.ReactNode; variant?: 'success' | 'info' | 'warning' | 'neutral' | 'primary' }) {
  const map = {
    success: { bg: H.successLight, fg: '#166534' },
    info: { bg: H.infoLight, fg: H.info },
    warning: { bg: H.warningLight, fg: '#7A4B00' },
    neutral: { bg: H.bg2, fg: H.ink2 },
    primary: { bg: H.primaryLight, fg: H.primaryDark },
  } as const;
  const { bg, fg } = map[variant];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: bg, alignSelf: 'flex-start' }}>
      <Text style={{ fontSize: 14, fontWeight: '700', color: fg }}>{children}</Text>
    </View>
  );
}

export function StatBox({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line }}>
      <Text style={{ fontSize: 32, fontWeight: '800', color: H.ink, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 14, color: H.ink3, marginTop: 6, fontWeight: '600', letterSpacing: 0.4 }}>{label}</Text>
    </View>
  );
}

export const H1 = ({ children, style }: any) => <Text style={[{ fontSize: 26, fontWeight: '800', color: H.ink, letterSpacing: -0.5 }, style]}>{children}</Text>;
export const H3 = ({ children, style }: any) => <Text style={[{ fontSize: 16, fontWeight: '700', color: H.ink }, style]}>{children}</Text>;
export const H4 = ({ children, style }: any) => <Text style={[{ fontSize: 15, fontWeight: '700', color: H.ink }, style]}>{children}</Text>;
export const Sub = ({ children, style }: any) => <Text style={[{ fontSize: 14, color: H.ink3 }, style]}>{children}</Text>;
export const Small = ({ children, style }: any) => <Text style={[{ fontSize: 14, color: H.ink3 }, style]}>{children}</Text>;
