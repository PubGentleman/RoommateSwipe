import { useBatch4ShellActive } from '../navigation/Batch4Shell';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ScrollView, Image, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useModeActions } from '../../hooks/useModeActions';
import { useChatFocused } from '../../utils/chatLayout';
import { pickAvatar } from '../../utils/avatar';
import { ownNameParts, safeInitials } from '../../utils/displayName';
import { HOST_D3 } from '../../utils/hostTabsD3';
import { openNativePi } from '../../utils/nativePiNavigation';

/**
 * D3 Host Chrome (Dec 29, 2026 spec):
 * - 60px white mobile/native header with coral Rhome logo (opens Logo Drawer, no hamburger icon, no Post button)
 *   and 44px round coral #FF5A4A Pi button with #111111 π glyph.
 * - Logo Drawer: logo + close, account row ("Host account"), Profile, Settings,
 *   "You're in Host Mode" with Renter | Host segmented toggle + "Switch to renter", and Sign out.
 */

const logoOnLight = require('../../assets/web/rhome-logo-onlight.png');
const LOGO_ASPECT = 960 / 308;

interface HostShellValue {
  active: boolean;
  openDrawer: () => void;
}
const HostMobileShellContext = createContext<HostShellValue>({ active: false, openDrawer: () => undefined });

/** True when the D3 host mobile/native top bar is drawn above the host tabs. */
export function useHostMobileShell(): boolean {
  return useContext(HostMobileShellContext).active;
}

/** 44px round coral #FF5A4A Pi button with #111111 π glyph (never yellow/amber, never white on coral). */
export function HostPiButton({ onPress, testID = 'host-pi-button' }: { onPress: () => void; testID?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open Pi assistant"
      testID={testID}
      hitSlop={4}
      style={st.piCircle}
    >
      <Text style={st.piGlyph}>π</Text>
    </Pressable>
  );
}

/** 60px white top bar for mobile web, native iOS, and native Android host tabs. */
export function HostMobileTopBar({
  onLogoPress,
  onPiPress,
  fixedWeb = false,
}: {
  onLogoPress: () => void;
  onPiPress: () => void;
  fixedWeb?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === 'web' ? 0 : insets.top;
  return (
    <View
      testID="host-mobile-topbar"
      style={[
        st.topBar,
        { paddingTop: topPad, height: 60 + topPad },
        fixedWeb && Platform.OS === 'web' ? (st.topBarFixed as any) : null,
      ]}
    >
      <Pressable
        onPress={onLogoPress}
        accessibilityRole="button"
        accessibilityLabel="Open menu"
        testID="host-top-bar-logo"
        hitSlop={6}
        style={st.logoBtn}
      >
        <Image
          source={logoOnLight}
          style={{ width: Math.round(28 * LOGO_ASPECT), height: 28 }}
          resizeMode="contain"
          accessibilityLabel="Rhome"
        />
      </Pressable>
      <View style={{ flex: 1 }} />
      <HostPiButton onPress={onPiPress} testID="top-bar-pi-button" />
    </View>
  );
}

/** Slide-out Host Logo Drawer matching Designer's D3 spec across mobile web, iOS, and Android. */
export function HostLogoDrawer({
  open,
  onClose,
  useWebRoutes = false,
}: {
  open: boolean;
  onClose: () => void;
  useWebRoutes?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { switchTo, signOut } = useModeActions();

  const own = ownNameParts(user);
  const fullName = [own.first, own.last ? own.last[0].toUpperCase() + '.' : ''].filter(Boolean).join(' ') || 'Host';
  const initials = safeInitials([own.first, own.last].filter(Boolean).join(' ') || 'H');
  const photos: any[] = (user as any)?.photos || (user as any)?.profileData?.photos || [];
  const avatar = pickAvatar((user as any)?.profilePicture, photos);

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const navigateSafe = useCallback((fn: () => void) => {
    onClose();
    setTimeout(() => {
      try { fn(); } catch { /* no-op */ }
    }, 30);
  }, [onClose]);

  const openProfile = () => {
    if (useWebRoutes) {
      navigation.navigate('WebProfile' as any);
    } else {
      navigation.navigate('Profile' as any, { screen: 'ProfileMain' } as any);
    }
  };

  const openSettings = () => {
    if (useWebRoutes) {
      navigation.navigate('WebSettings' as any);
    } else {
      navigation.navigate('Profile' as any, { screen: 'Settings' } as any);
    }
  };

  const handleSwitchRenter = () => {
    navigateSafe(() => { void switchTo('renter'); });
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.drawerOverlay}>
        <View
          style={[
            st.drawerSheet,
            {
              paddingTop: (Platform.OS === 'web' ? 16 : insets.top + 12),
              paddingBottom: (Platform.OS === 'web' ? 16 : insets.bottom + 12),
            },
          ]}
          testID="host-logo-drawer"
          accessibilityViewIsModal
        >
          {/* Header: coral logo + close */}
          <View style={st.drawerHead}>
            <Image
              source={logoOnLight}
              style={{ width: Math.round(24 * LOGO_ASPECT), height: 24 }}
              resizeMode="contain"
              accessibilityLabel="Rhome"
            />
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close menu"
              testID="host-drawer-close"
              style={st.closeBtn}
            >
              <Feather name="x" size={20} color={HOST_D3.ink} />
            </Pressable>
          </View>

          {/* Account row */}
          <Pressable
            onPress={() => navigateSafe(openProfile)}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            testID="host-drawer-account"
            style={st.accountRow}
          >
            {avatar ? (
              <Image source={{ uri: avatar }} style={st.avatar} />
            ) : (
              <View style={[st.avatar, st.avatarFallback]}>
                <Text style={st.avatarInitials}>{initials}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.accountName} numberOfLines={1}>{fullName}</Text>
              <Text style={st.accountRole} numberOfLines={1}>Host account</Text>
            </View>
          </Pressable>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8 }}>
            <Pressable
              onPress={() => navigateSafe(openProfile)}
              accessibilityRole="link"
              accessibilityLabel="Profile"
              testID="host-drawer-profile"
              style={st.drawerItem}
            >
              <Feather name="user" size={18} color={HOST_D3.ink} />
              <Text style={st.drawerItemText}>Profile</Text>
              <Feather name="chevron-right" size={16} color={HOST_D3.secondary} />
            </Pressable>

            <Pressable
              onPress={() => navigateSafe(openSettings)}
              accessibilityRole="link"
              accessibilityLabel="Settings"
              testID="host-drawer-settings"
              style={st.drawerItem}
            >
              <Feather name="settings" size={18} color={HOST_D3.ink} />
              <Text style={st.drawerItemText}>Settings</Text>
              <Feather name="chevron-right" size={16} color={HOST_D3.secondary} />
            </Pressable>

            {/* Mode switch card */}
            <View style={st.modeCard} testID="host-drawer-mode-card">
              <Text style={st.modeHeading}>You're in Host Mode</Text>
              <View style={st.modeTrack} accessibilityRole="tablist" accessibilityLabel="App mode">
                <Pressable
                  onPress={handleSwitchRenter}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: false }}
                  testID="host-drawer-seg-renter"
                  style={st.modeSeg}
                >
                  <Text style={st.modeSegText}>Renter</Text>
                </Pressable>
                <Pressable
                  onPress={onClose}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: true }}
                  testID="host-drawer-seg-host"
                  style={[st.modeSeg, st.modeSegActive]}
                >
                  <Text style={[st.modeSegText, st.modeSegTextActive]}>Host</Text>
                </Pressable>
              </View>
              <Pressable
                onPress={handleSwitchRenter}
                accessibilityRole="button"
                accessibilityLabel="Switch to renter"
                testID="host-drawer-switch-renter"
                style={st.switchBtn}
              >
                <Feather name="repeat" size={15} color={HOST_D3.ink} />
                <Text style={st.switchBtnText}>Switch to renter</Text>
              </Pressable>
            </View>
          </ScrollView>

          <Pressable
            onPress={() => navigateSafe(() => { void signOut(); })}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            testID="host-drawer-sign-out"
            style={[st.drawerItem, st.signOutRow]}
          >
            <Feather name="log-out" size={18} color={HOST_D3.secondary} />
            <Text style={st.drawerItemText}>Sign out</Text>
          </Pressable>
        </View>
        <Pressable
          style={st.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        />
      </View>
    </Modal>
  );
}

/**
 * Wraps HostTabNavigator on mobile web (<768px), native iOS, and native Android so every host tab
 * gets the exact 60px white D3 header (coral logo -> drawer, round coral Pi button).
 */
export function HostMobileShellProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const chatFocused = useChatFocused();
  const batch4Shell = useBatch4ShellActive();
  const navigation = useNavigation<any>();
  const value = useMemo<HostShellValue>(
    () => ({ active: enabled, openDrawer: () => setDrawerOpen(true) }),
    [enabled]
  );

  const openPi = useCallback(() => {
    if (Platform.OS === 'web') {
      try { navigation.navigate('WebAIAssistant' as any); } catch { /* no-op */ }
    } else {
      try { openNativePi(); } catch {
        try { navigation.navigate('AIAssistant' as any); } catch { /* no-op */ }
      }
    }
  }, [navigation]);

  if (!enabled) return <>{children}</>;

  return (
    <HostMobileShellContext.Provider value={value}>
      <View style={{ flex: 1, backgroundColor: HOST_D3.canvas }}>
        {chatFocused || batch4Shell ? null : (
          <HostMobileTopBar onLogoPress={() => setDrawerOpen(true)} onPiPress={openPi} />
        )}
        <View style={{ flex: 1 }}>{children}</View>
      </View>
      <HostLogoDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} useWebRoutes={Platform.OS === 'web'} />
    </HostMobileShellContext.Provider>
  );
}

const st = StyleSheet.create({
  topBar: {
    backgroundColor: HOST_D3.card,
    borderBottomWidth: 1,
    borderBottomColor: HOST_D3.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  topBarFixed: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 300,
  },
  logoBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  piCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  piGlyph: {
    color: HOST_D3.inkOnCoral,
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 22,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerSheet: {
    width: 300,
    maxWidth: '86%',
    height: '100%',
    backgroundColor: HOST_D3.card,
    paddingHorizontal: 16,
    borderRightWidth: 1,
    borderRightColor: HOST_D3.border,
  },
  drawerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    marginBottom: 12,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HOST_D3.canvas,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: HOST_D3.canvas,
    marginBottom: 8,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarFallback: {
    backgroundColor: HOST_D3.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: HOST_D3.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  accountName: {
    fontSize: 16,
    fontWeight: '800',
    color: HOST_D3.ink,
  },
  accountRole: {
    fontSize: 14,
    color: HOST_D3.secondary,
    marginTop: 2,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  drawerItemText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: HOST_D3.ink,
  },
  modeCard: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: HOST_D3.canvas,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    gap: 10,
  },
  modeHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.ink,
  },
  modeTrack: {
    flexDirection: 'row',
    backgroundColor: HOST_D3.card,
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: HOST_D3.border,
  },
  modeSeg: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSegActive: {
    backgroundColor: HOST_D3.ink,
  },
  modeSegText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.secondary,
  },
  modeSegTextActive: {
    color: '#FFFFFF',
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
  },
  switchBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.ink,
  },
  signOutRow: {
    borderTopWidth: 1,
    borderTopColor: HOST_D3.border,
    paddingTop: 8,
    marginTop: 8,
    borderRadius: 0,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
  },
});
