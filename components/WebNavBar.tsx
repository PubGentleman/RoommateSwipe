import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { Feather } from './VectorIcons';
import { useTheme } from '../hooks/useTheme';
import { useNotificationContext } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { confirmAction } from '../screens/web/_actions';
import { WebBrandLogo } from './WebBrandLogo';

import { palette } from '../constants/tokens';
interface NavItem {
  key: string;
  icon: string;
  label: string;
}

interface WebNavBarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
}

export function WebNavBar({ items, activeKey, onSelect }: WebNavBarProps) {
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const { unreadCount } = useNotificationContext();
  const { logout } = useAuth();
  const { width } = useWindowDimensions();
  const isCompact = width < 900;

  if (Platform.OS !== 'web') return null;

  const onSignOut = async () => {
    const ok = await confirmAction('Sign out of Rhome?', { title: 'Sign out', confirmText: 'Sign out' });
    if (!ok) return;
    logout().catch(() => {});
  };

  return (
    <View style={styles.bar} accessibilityRole="navigation">
      <View style={styles.inner}>
        <WebBrandLogo height={34} tone={isDark ? 'onDark' : 'onLight'} />
        <View style={styles.navItems}>
          {items.map((item) => {
            const isActive = activeKey === item.key;
            const color = isActive ? palette.coral : '#A0A0A0';
            const showBadge = item.key === 'Messages' && unreadCount > 0;

            return (
              <Pressable
                key={item.key}
                style={[styles.navItem, isActive && styles.navItemActive]}
                onPress={() => onSelect(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={item.label}
              >
                <View>
                  <Feather name={item.label === 'Roommates' ? 'users' : item.icon as any} size={item.label === 'Roommates' ? 24 : 18} color={item.label === 'Roommates' ? '#111111' : color} />
                  {showBadge ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
                {!isCompact ? <Text style={[styles.navLabel, { color }]}>{item.label}</Text> : null}
              </Pressable>
            );
          })}
          <Pressable
            style={styles.navItem}
            onPress={onSignOut}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
          >
            <Feather name="log-out" size={18} color="#A0A0A0" />
            {!isCompact ? <Text style={[styles.navLabel, { color: '#A0A0A0' }]}>Sign out</Text> : null}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  bar: {
    backgroundColor: theme.card,
    borderBottomWidth: 1, borderColor: theme.border,
    ...(Platform.OS === 'web' ? { position: 'sticky' as any, top: 0, zIndex: 100 } : {}),
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 12,
    maxWidth: 1200,
    width: '100%' as any,
    alignSelf: 'center',
  },
  logo: {
    fontSize: 24,
    fontWeight: '800',
    color: palette.coral,
    letterSpacing: -1,
  },
  navItems: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  navItemActive: {
    backgroundColor: 'rgba(255, 107, 91, 0.1)',
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    backgroundColor: '#FF4757',
    borderRadius: 9,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: theme.text,
    fontSize: 9,
    fontWeight: '700',
  },
});
