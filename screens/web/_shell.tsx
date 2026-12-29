import React from 'react';
import { Feather } from '@expo/vector-icons';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWebChatKeyboard } from '../../hooks/useWebChatKeyboard';
import { a11yState } from '../../utils/a11y';
import { useNavigation, useRoute } from '@react-navigation/native';
import { SidebarFrame, useSidebarInsets } from '../../components/web/SidebarPanel';
import { tokens, badgeColors, palette, MIN_TAP, MIN_TEXT } from '../../constants/tokens';
import { webVar } from '../../constants/webThemeVars';
import { navKeyEnabled } from '../../constants/noLicenseFlags';
import { HOST_WEB_NAV, RENTER_WEB_NAV, isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { WHOLE_RENTER_WEB_NAV, WHOLE_RENTER_HIDDEN_WEB, isWholeRenterProfile } from '../../utils/wholeApartment';

export const C = {
  bg: webVar('bg'),
  bg2: webVar('bg2'),
  bg3: webVar('bg3'),
  ink: webVar('ink'),
  ink2: webVar('ink2'),
  ink3: webVar('ink3'),
  ink4: webVar('ink4'), // light = palette.ink3 (M1); dark #8A8A8A
  primary: tokens.primary,
  onPrimary: tokens.onPrimary, // dark ink on coral, 6.43:1 (white was 2.78:1) — M1
  primaryText: tokens.primaryText, // coral-family text/links on white, 5.81:1
  primaryDark: webVar('primaryDark'),
  primaryLight: webVar('primaryLight'),
  secondary: '#4ECDC4',
  secondaryLight: webVar('secondaryLight'),
  info: '#5B7FFF',
  success: '#3ECF8E',
  warning: '#FFA500',
  error: tokens.errorText, // was #FF4757 (white on it 2.88:1) — M1
  line: webVar('line'),
  lineLight: webVar('lineLight'),
  shadowSm: '0 1px 2px rgba(15, 23, 42, 0.04)',
  shadowMd: '0 4px 12px rgba(15, 23, 42, 0.06)',
  shadowLg: '0 10px 30px rgba(15, 23, 42, 0.08)',
};

export const R = { xs: 8, sm: 12, md: 16, lg: 16, xl: 16, full: 999 };

export function isWeb() {
  return Platform.OS === 'web';
}

interface WebShellProps {
  children: React.ReactNode;
  scroll?: boolean;
  noPadding?: boolean;
  bg?: string;
}

export function WebShell({ children, scroll = true, noPadding, bg }: WebShellProps) {
  const inner = (
    <View style={[s.inner, !noPadding && s.padded, { backgroundColor: bg || C.bg }]}>
      {children}
    </View>
  );
  if (!scroll) return <View style={[s.outer, { backgroundColor: bg || C.bg }]}>{inner}</View>;
  return (
    <ScrollView style={[s.outer, { backgroundColor: bg || C.bg }]} contentContainerStyle={{ flexGrow: 1 }}>
      {inner}
    </ScrollView>
  );
}

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'info' | 'warning' | 'error' | 'neutral' | 'primary';
}
export function Badge({ children, variant = 'default' }: BadgeProps) {
  const styles = badgeVariants[variant];
  return (
    <View style={[bs.badge, styles.bg]}>
      <Text style={[bs.text, styles.text]}>{children}</Text>
    </View>
  );
}

// Solid fills with a passing text color instead of 12% tints (M1). Values: constants/tokens.ts.
const badgeVariants = {
  default: { bg: { backgroundColor: badgeColors.default.bg, borderColor: 'transparent' }, text: { color: badgeColors.default.fg } },
  primary: { bg: { backgroundColor: badgeColors.primary.bg, borderColor: 'transparent' }, text: { color: badgeColors.primary.fg } },
  success: { bg: { backgroundColor: badgeColors.success.bg, borderColor: 'transparent' }, text: { color: badgeColors.success.fg } },
  info: { bg: { backgroundColor: badgeColors.info.bg, borderColor: 'transparent' }, text: { color: badgeColors.info.fg } },
  warning: { bg: { backgroundColor: badgeColors.warning.bg, borderColor: 'transparent' }, text: { color: badgeColors.warning.fg } },
  error: { bg: { backgroundColor: badgeColors.error.bg, borderColor: 'transparent' }, text: { color: badgeColors.error.fg } },
  neutral: { bg: { backgroundColor: C.bg2, borderColor: C.line }, text: { color: C.ink2 } },
};

const bs = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: R.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start' as any,
    flexDirection: 'row',
  },
  text: { fontSize: MIN_TEXT, fontWeight: '600' },
});

interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  full?: boolean;
  icon?: string;
  iconElement?: React.ReactNode;
  displayLabel?: string;
  style?: any;
  disabled?: boolean;
}
export function Button({ label, onPress, variant = 'primary', size = 'md', full, icon, iconElement, displayLabel, style, disabled }: ButtonProps) {
  const sizeStyle = size === 'sm' ? btn.sm : size === 'lg' ? btn.lg : btn.md;
  const variantBg =
    variant === 'primary' ? { backgroundColor: C.primary, borderColor: 'transparent' } :
    variant === 'outline' ? { backgroundColor: C.bg, borderColor: C.lineLight } :
    variant === 'danger' ? { backgroundColor: C.error, borderColor: C.error } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const variantTxt =
    variant === 'primary' ? C.onPrimary :
    variant === 'outline' ? C.ink :
    variant === 'danger' ? '#FFFFFF' :
    C.ink2;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...a11yState({ disabled: !!disabled })}
      testID={`btn-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      style={[btn.base, sizeStyle, variantBg, full ? { width: '100%' } : null, disabled ? { opacity: 0.5 } : null, style]}
    >
      {iconElement}
      {icon ? (/^[a-z0-9-]+$/.test(icon) ? <Feather name={icon as any} size={15} color={variantTxt} /> : <Text style={{ fontSize: 14 }}>{icon}</Text>) : null}
      <Text style={[btn.text, { color: variantTxt, fontSize: MIN_TEXT }]}>{displayLabel ?? label}</Text>
    </Pressable>
  );
}

const btn = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 0,
    minHeight: MIN_TAP, // 44pt target (S3)
  },
  sm: { paddingHorizontal: 12, paddingVertical: 6 },
  md: { paddingHorizontal: 16, paddingVertical: 10 },
  lg: { paddingHorizontal: 20, paddingVertical: 14 },
  text: { fontWeight: '700' },
});

export const Card = ({ children, style, elevated }: { children: React.ReactNode; style?: any; elevated?: boolean }) => (
  <View style={[
    {
      backgroundColor: C.bg,
      borderRadius: 16,
      // D3 hairline so white cards stay clearly separated from the #F2F3F5 canvas (Dec 27 2026).
      borderWidth: 1,
      borderColor: C.line,
      padding: 20,
      ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {}),
    },
    elevated && (Platform.OS === 'web' ? ({ boxShadow: '0 2px 10px rgba(17,17,17,0.05), 0 12px 32px rgba(17,17,17,0.07)' } as any) : { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }),
    style,
  ]}>
    {children}
  </View>
);

export const Avatar = ({ initials, size = 40, gradient, style }: { initials: string; size?: number; gradient?: [string, string]; style?: any }) => (
  <View style={[
    {
      width: size,
      height: size,
      borderRadius: size / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: gradient ? gradient[0] : C.primary,
      ...(Platform.OS === 'web' && gradient ? { backgroundImage: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any : {}),
    },
    style,
  ]}>
    <Text style={{ color: '#111111', fontSize: size * 0.4, fontWeight: '700' }}>{initials}</Text>
  </View>
);

export const H1 = ({ children, style }: any) => <Text style={[{ fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }, style]}>{children}</Text>;
export const H2 = ({ children, style }: any) => <Text style={[{ fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.3 }, style]}>{children}</Text>;
export const H3 = ({ children, style }: any) => <Text style={[{ fontSize: 17, fontWeight: '700', color: C.ink }, style]}>{children}</Text>;
export const Sub = ({ children, style }: any) => <Text style={[{ fontSize: 14, color: C.ink3 }, style]}>{children}</Text>;

const s = StyleSheet.create({
  outer: { flex: 1 },
  inner: { flex: 1 },
  padded: { padding: 32 },
});

export const SIDEBAR_OFFSET = 240;
/** @deprecated use useSidebarInsets(): kept for callers that only need the wide-screen offset. */
export function useSidebarOffset() {
  if (Platform.OS !== 'web') return 0;
  if (typeof window === 'undefined') return SIDEBAR_OFFSET;
  return window.innerWidth >= 768 ? SIDEBAR_OFFSET : 0;
}
const AGENT_NAV_ITEMS = [
  { key: 'WebAgentGroups', label: 'Groups' },
  { key: 'WebAgentBuildGroup', label: 'Build group' },
  { key: 'WebAgentShortlists', label: 'Shortlists' },
  { key: 'WebAgentBrowseRenters', label: 'Browse renters' },
  { key: 'WebMessages', label: 'Messages' },
];

const COMPANY_NAV_ITEMS = [
  { key: 'WebCompanyDashboard', label: 'Dashboard' },
  { key: 'WebCompanyPipeline', label: 'Pipeline' },
  { key: 'WebCompanyListings', label: 'Properties' },
  { key: 'WebCompanyTeam', label: 'Team' },
  { key: 'WebCompanyAnalytics', label: 'Analytics' },
  { key: 'WebMessages', label: 'Messages' },
];

function ContextualSidebar() {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const auth: any = (() => { try { return require('../../contexts/AuthContext').useAuth(); } catch { return {}; } })();
  const user = auth?.user;
  if (!user) return null; // signed-out visitors keep the public pages without an account sidebar
  const appRole = resolveAppRole(user);
  const base: readonly { key: string; label: string }[] =
    appRole === 'agent' ? AGENT_NAV_ITEMS
    : appRole === 'company' ? COMPANY_NAV_ITEMS
    : appRole === 'host' ? HOST_WEB_NAV
    : isWholeRenterProfile(user) ? WHOLE_RENTER_WEB_NAV
    : RENTER_WEB_NAV;
  React.useEffect(() => {
    if (appRole === 'renter' && isWholeRenterProfile(user) && WHOLE_RENTER_HIDDEN_WEB.includes(route.name)) {
      try { navigation.navigate('WebDiscover'); } catch { /* ignore */ }
    }
  }, [appRole, user, route.name, navigation]);
  const items = base.filter((it) => navKeyEnabled(it.key)).map((it) => ({ key: it.key, icon: '', label: it.label }));
  return (
    <SidebarFrame
      items={items}
      activeKey={route.name}
      onSelect={(key) => {
        try { navigation.navigate(key as any); } catch {}
      }}
    />
  );
}

import { WebToastHost } from '../../components/WebToastHost';

export function WebPage({ children, bg, focusedChat = false }: { children: React.ReactNode; bg?: string; focusedChat?: boolean }) {
  const insets = useSidebarInsets();
  const showOwnSidebar = Platform.OS === 'web';

  if (Platform.OS === 'web') {
    const auth: any = (() => { try { return require('../../contexts/AuthContext').useAuth(); } catch { return {}; } })();
    const u = auth?.user;
    const appRole = resolveAppRole(u);
    if (isHostSide(appRole)) {
      if (appRole === 'company') {
        const { CompanyShell } = require('./company/_shell');
        return <CompanyShell>{children}</CompanyShell>;
      }
      if (appRole === 'agent') {
        const { AgentShell } = require('./agent/_shell');
        return <AgentShell>{children}</AgentShell>;
      }
      const { HostShell } = require('./host/_shell');
      return focusedChat ? <HostShell focusedChat noPadding scroll={false}>{children}</HostShell> : <HostShell>{children}</HostShell>;
    }
  }

  const signedIn = !!((() => { try { return require('../../contexts/AuthContext').useAuth(); } catch { return {}; } })()?.user);
  if (focusedChat) return <FocusedChatPage bg={bg}>{children}</FocusedChatPage>;
  return (
    <View style={{ flex: 1, paddingLeft: signedIn ? insets.paddingLeft : 0, paddingTop: signedIn ? insets.paddingTop : 0, paddingBottom: signedIn && insets.paddingLeft === 0 ? 64 : 0, backgroundColor: bg || C.bg2 }}>
      {showOwnSidebar ? <ContextualSidebar /> : null}
      <WebToastHost />
      {children}
    </View>
  );
}

function useAuthUser() {
  const { useAuth: authHook } = require('../../contexts/AuthContext');
  return authHook()?.user;
}

/** Mobile web chats are full-screen. Desktop keeps its split view and site navigation. */
function FocusedChatPage({ children, bg }: { children: React.ReactNode; bg?: string }) {
  const insets = useSidebarInsets();
  const safe = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = Platform.OS === 'web' && width < 768;
  const keyboard = useWebChatKeyboard(narrow);
  const signedIn = !!useAuthUser();
  if (narrow) {
    return (
      <View testID="web-focused-chat" style={{ flex: 1, minHeight: 0, maxHeight: '100dvh' as any, paddingTop: safe.top, paddingBottom: keyboard || safe.bottom, backgroundColor: bg || C.bg2, overflow: 'hidden' }}>
        <WebToastHost />
        {children}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, minHeight: 0, paddingLeft: signedIn ? insets.paddingLeft : 0, paddingTop: signedIn ? insets.paddingTop : 0, paddingBottom: signedIn && insets.paddingLeft === 0 ? 64 : 0, backgroundColor: bg || C.bg2 }}>
      {Platform.OS === 'web' ? <ContextualSidebar /> : null}
      <WebToastHost />
      {children}
    </View>
  );
}

