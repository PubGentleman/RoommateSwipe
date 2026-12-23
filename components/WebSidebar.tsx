import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { SidebarPanelBody } from './web/SidebarPanel';
import { webVar } from '../constants/webThemeVars';

export const SIDEBAR_WIDTH = 240;
export const SIDEBAR_COLLAPSED_WIDTH = 240;

interface NavItem { key: string; icon: string; label: string }

interface WebSidebarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
}

// The logo image (WebBrandLogo) and the role badge (resolveAppRole(user)) now live in components/web/SidebarPanel.
/** Web tab-bar sidebar (desktop web, >= 768px). Dec 14 2026: renders the richer sidebar panel. */
export function WebSidebar({ items, activeKey, onSelect }: WebSidebarProps) {
  // Dec 14 2026: the web tab bars use the richer sidebar (components/web/SidebarPanel). Only rendered at >= 768px.
  if (Platform.OS !== 'web') return null;
  return (
    <View style={[ss.sidebar, { width: SIDEBAR_WIDTH }]}>
      <SidebarPanelBody items={items} activeKey={activeKey} onSelect={onSelect} />
    </View>
  );
}

export function WebSidebarLayout({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return <View style={{ flex: 1, marginLeft: SIDEBAR_WIDTH }}>{children}</View>;
}

const ss = StyleSheet.create({
  sidebar: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: webVar('bg'),
    borderRightWidth: 1,
    borderRightColor: webVar('line'),
    zIndex: 200,
  },
});
