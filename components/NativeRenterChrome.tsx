import { useFocusEffect } from '@react-navigation/native';
import { INVITE_COPY } from '../constants/boostDraftStrings';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useChatFocused } from '../utils/chatLayout';
import { View, Text, Pressable, TextInput, StyleSheet, Modal, ScrollView, Image, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { openNativePi, openNativeRenterTab } from '../utils/nativePiNavigation';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../hooks/useTheme';
import { useModeActions } from '../hooks/useModeActions';
import { pickAvatar } from '../utils/avatar';
import { ownNameParts, safeInitials } from '../utils/displayName';
import { resolveAppRole } from '../utils/roleAccess';
import { useNativeDiscoverSearch } from './NativeDiscoverChrome';
import { getCityMarket } from '../constants/cityAreas';
import { RhomeAccountDrawer, RoleSwitchOverlayHost } from './navigation/RhomeAccountDrawer';

/**
 * CTO-168 (Errol, Dec 27 2026): native iOS/Android renter chrome.
 * Top bar on every renter tab: coral Rhome logo (opens the Profile & account drawer) + Search NYC (Rooms) or the
 * screen title + one-tap Pi button. Bottom bar: Places / Roommates / Groups / Messages.
 */

const logoOnLight = require('../assets/web/rhome-logo-onlight.png');
const logoOnDark = require('../assets/web/rhome-logo-ondark.png');
const LOGO_ASPECT = 960 / 308;

interface ShellValue {
  active: boolean;
  routeName: string;
  openDrawer: () => void;
  inviteHeader?: boolean;
  setInviteHeader?: (active: boolean) => void;
}
const NativeRenterShellContext = createContext<ShellValue>({ active: false, routeName: 'Discover', openDrawer: () => undefined });

/** True when the native renter shell top bar is drawn above the tabs (native iOS/Android only). */
export function useNativeRenterShell(): boolean {
  return useContext(NativeRenterShellContext).active && Platform.OS !== 'web';
}

const TITLES: Record<string, string> = {
  Discover: 'Places',
  Explore: 'Places',
  Roommates: 'Roommates',
  Groups: 'Groups',
  MyGroup: 'Groups',
  Messages: 'Messages',
  Profile: 'Profile',
  Saved: 'Saved',
  Pi: 'Pi',
  Events: 'Events',
};

export function NativeRenterShellProvider({ routeName, children, hideTopBar = false }: { routeName: string; children: React.ReactNode; hideTopBar?: boolean }) {
  const [open, setOpen] = useState(false);
  const [inviteHeader, setInviteHeader] = useState(false);
  const chatFocused = useChatFocused();
  const value = useMemo(() => ({ active: Platform.OS !== 'web', routeName, openDrawer: () => setOpen(true), inviteHeader, setInviteHeader }), [routeName, inviteHeader]);
  if (Platform.OS === 'web') return <>{children}</>;
  return (
    <NativeRenterShellContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        {hideTopBar || chatFocused ? null : <NativeRenterTopBar />}
        <View style={{ flex: 1 }}>{children}</View>
      </View>
      <RhomeAccountDrawer open={open} onClose={() => setOpen(false)} />
      <RoleSwitchOverlayHost />
    </NativeRenterShellContext.Provider>
  );
}

export function NativePiButton() {
  return (
    <Pressable
      onPress={() => { openNativePi(); }}
      accessibilityRole="button"
      accessibilityLabel="Open Pi"
      testID="top-bar-pi-button"
      hitSlop={6}
      style={ns.piBtn}
    >
      <Text style={ns.piGlyph}>π</Text>
      <Feather name="zap" size={12} color="#C62F28" />
    </Pressable>
  );
}

function NativeRenterTopBar() {
  const insets = useSafeAreaInsets();
  const { isDark, theme } = useTheme();
  const { routeName, openDrawer, inviteHeader } = useContext(NativeRenterShellContext);
  const isRooms = routeName === 'Discover' || routeName === 'Explore';
  if (inviteHeader) {
    return (
      <View
        testID="native-renter-topbar"
        style={[ns.top, {
          justifyContent: 'space-between', paddingTop: insets.top, height: 60 + insets.top,
          backgroundColor: isDark ? theme.headerBackground : '#FFFFFF',
          borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(17,17,17,.06)',
        }]}
      >
        <Pressable onPress={openDrawer} accessibilityRole="button" accessibilityLabel={INVITE_COPY.a11yOpenMenu} testID="top-bar-logo-button" style={ns.logoBtn}>
          <Image source={isDark ? logoOnDark : logoOnLight} style={{ width: Math.round(28 * LOGO_ASPECT), height: 28 }} resizeMode="contain" accessibilityLabel="Rhome" />
        </Pressable>
        <Pressable
          onPress={() => { openNativePi(); }}
          accessibilityRole="button"
          accessibilityLabel={INVITE_COPY.a11yPi}
          testID="top-bar-pi-button"
          style={{ width: 44, height: 44, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: '#111111', fontWeight: '800', fontSize: 22, fontFamily: 'PlusJakartaSans-Bold' }}>π</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View
      testID="native-renter-topbar"
      style={[
        ns.top,
        { paddingTop: insets.top, height: 52 + insets.top, backgroundColor: isDark ? theme.headerBackground : '#FFFFFF', borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB' },
      ]}
    >
      <Pressable
        onPress={openDrawer}
        accessibilityRole="button"
        accessibilityLabel="Open profile and account menu"
        testID="top-bar-logo-button"
        hitSlop={6}
        style={ns.logoBtn}
      >
        <Image source={isDark ? logoOnDark : logoOnLight} style={{ width: Math.round(28 * LOGO_ASPECT), height: 28 }} resizeMode="contain" accessibilityLabel="Rhome" />
      </Pressable>
      {isRooms ? (
        <NativeRoomsSearch />
      ) : (
        <View style={ns.titleWrap}>
          {routeName === 'Profile' || routeName === 'ProfileMain' ? null : (
            <Text style={[ns.title, { color: isDark ? theme.text : '#111111' }]} numberOfLines={1} accessibilityRole="header" testID="top-bar-screen-title">
              {TITLES[routeName] || routeName}
            </Text>
          )}
        </View>
      )}
      <NativePiButton />
    </View>
  );
}

export function useNativeInviteHeader(): void {
  const { setInviteHeader } = useContext(NativeRenterShellContext);
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web' || !setInviteHeader) return;
    setInviteHeader(true);
    return () => setInviteHeader(false);
  }, [setInviteHeader]));
}

function NativeRoomsSearch() {
  const { isDark, theme } = useTheme();
  const { q, setQ } = useNativeSearchBridge();
  return (
    <View style={[ns.search, { backgroundColor: isDark ? '#262626' : '#F2F3F5' }]}>
      <Feather name="search" size={16} color={isDark ? theme.textSecondary : '#596068'} />
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search NYC"
        placeholderTextColor={isDark ? theme.textSecondary : '#596068'}
        accessibilityLabel="Search NYC"
        testID="native-discover-search"
        returnKeyType="search"
        style={[ns.searchInput, { color: isDark ? theme.text : '#111111' }]}
      />
    </View>
  );
}

function useNativeSearchBridge() {
  return useNativeDiscoverSearch();
}

function NativeAccountDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isDark, theme } = useTheme();
  const auth: any = useAuth();
  const user = auth?.user;
  const { signOut } = useModeActions();
  const role = resolveAppRole(user);
  const own = ownNameParts(user);
  const name = [own.first, own.last].filter(Boolean).join(' ') || 'Renter';
  const initials = safeInitials(name);
  const photos: any[] = user?.photos || user?.profileData?.photos || [];
  const avatar = pickAvatar(user?.profilePicture, photos);
  const go = useCallback((fn: () => void) => { onClose(); setTimeout(fn, 50); }, [onClose]);
  const bg = isDark ? theme.card || '#1A1A1A' : '#FFFFFF';
  const ink = isDark ? theme.text : '#111111';
  const ink2 = isDark ? theme.textSecondary : '#4A4F55';
  const items: Array<{ key: string; label: string; icon: any; onPress: () => void }> = [
    { key: 'profile', label: 'Profile', icon: 'user', onPress: () => { openNativeRenterTab('Profile', 'ProfileMain'); } },
    { key: 'saved', label: 'Saved / Shortlist', icon: 'heart', onPress: () => { openNativeRenterTab('Saved'); } },
    { key: 'city-areas', label: `${getCityMarket().cityShortName} ${getCityMarket().areaTermPlural}`, icon: 'map', onPress: () => navigation.navigate('CityAreas') },
    { key: 'settings', label: 'Account & Settings', icon: 'settings', onPress: () => { openNativeRenterTab('Profile', 'ProfileMain'); } }, // native Settings hub lives on the Profile screen
    { key: 'help', label: 'Help / FAQ', icon: 'help-circle', onPress: () => { openNativeRenterTab('Profile', 'SupportChat'); } },
    { key: 'pi', label: 'Pi assistant', icon: 'cpu', onPress: () => { openNativePi(); } },
  ];
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={[ns.drawer, { backgroundColor: bg, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]} testID="logo-account-drawer">
          <View style={ns.drawerHead}>
            <Text style={[ns.drawerHeadText, { color: ink }]}>Account</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" testID="logo-drawer-close" style={ns.closeBtn}>
              <Feather name="x" size={20} color={ink} />
            </Pressable>
          </View>
          <Pressable onPress={() => go(() => { openNativeRenterTab('Profile', 'ProfileMain'); })} style={ns.userRow} accessibilityRole="button" accessibilityLabel="Open profile">
            {avatar ? (
              <Image source={{ uri: avatar }} style={ns.avatar} />
            ) : (
              <View style={[ns.avatar, { backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ color: '#111111', fontWeight: '800' }}>{initials}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[ns.userName, { color: ink }]} numberOfLines={1}>{name}</Text>
              <Text style={[ns.userRole, { color: ink2 }]} numberOfLines={1}>{role === 'renter' ? 'Renter' : role === 'host' ? 'Host' : String(role)}</Text>
            </View>
          </Pressable>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8 }}>
            {items.map((it) => (
              <Pressable
                key={it.key}
                onPress={() => go(() => { try { it.onPress(); } catch { /* no-op */ } })}
                accessibilityRole="link"
                accessibilityLabel={it.label}
                testID={'logo-drawer-' + it.key}
                style={ns.item}
              >
                <Feather name={it.icon} size={18} color={it.key === 'pi' ? '#C62F28' : ink2} />
                <Text style={[ns.itemText, { color: ink }]}>{it.label}</Text>
                <Feather name="chevron-right" size={16} color={ink2} />
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            onPress={() => go(() => { void signOut(); })}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            testID="logo-drawer-sign-out"
            style={[ns.item, { borderTopWidth: 1, borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB' }]}
          >
            <Feather name="log-out" size={18} color={ink2} />
            <Text style={[ns.itemText, { color: ink }]}>Sign out</Text>
          </Pressable>
        </View>
        <Pressable style={ns.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}

const ns = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderBottomWidth: 1 },
  logoBtn: { minHeight: 44, justifyContent: 'center' },
  search: { flex: 1, minWidth: 0, height: 40, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 0 },
  titleWrap: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  piBtn: {
    minHeight: 36, paddingHorizontal: 10, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A',
  },
  piGlyph: { color: '#C62F28', fontWeight: '800', fontSize: 17 },
  drawer: { width: 300, maxWidth: '86%', height: '100%', paddingHorizontal: 12 },
  drawerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: 8 },
  drawerHeadText: { fontSize: 18, fontWeight: '800' },
  closeBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(17,17,17,0.05)' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, backgroundColor: 'rgba(255,90,74,0.10)' },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  userName: { fontSize: 16, fontWeight: '800' },
  userRole: { fontSize: 13, marginTop: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 10, borderRadius: 12 },
  itemText: { flex: 1, fontSize: 15, fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
});
