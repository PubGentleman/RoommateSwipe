import React from 'react';
import { View, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { SidebarPanelBody, SIDEBAR_NARROW_BREAKPOINT } from './web/SidebarPanel';
import { webVar } from '../constants/webThemeVars';
import { useDiscoverPlacesChrome } from './web/DiscoverPlacesLayout';

export const SIDEBAR_WIDTH = 240;
export const SIDEBAR_COLLAPSED_WIDTH = 240;

interface NavItem { key: string; icon: string; label: string }

interface WebSidebarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
}

// The logo image (WebBrandLogo) and the role badge (resolveAppRole(user)) now live in components/web/SidebarPanel.
export function WebSidebar({ items, activeKey, onSelect }: WebSidebarProps) {
  const placesChrome = useDiscoverPlacesChrome();
  if (Platform.OS !== 'web') return null;
  return (
    <View style={[ss.sidebar, { width: SIDEBAR_WIDTH }, placesChrome && { top: 0 }]}>
      <SidebarPanelBody items={items} activeKey={activeKey} onSelect={onSelect} />
    </View>
  );
}

export function WebSidebarLayout({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web') return <>{children}</>;
  const isNarrow = width < SIDEBAR_NARROW_BREAKPOINT;
  return <View style={{ flex: 1, marginLeft: isNarrow ? 0 : SIDEBAR_WIDTH }}>{children}</View>;
}

const ss = StyleSheet.create({
  sidebar: {
    position: 'fixed' as any,
    top: 64,
    left: 0,
    bottom: 0,
    backgroundColor: webVar('bg'),
    borderRightColor: webVar('line'),
    zIndex: 200,
  },
});
