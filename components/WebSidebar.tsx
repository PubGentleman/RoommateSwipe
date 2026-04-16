import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { Feather } from './VectorIcons';
import { useTheme } from '../hooks/useTheme';
import { useNotificationContext } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';

export const SIDEBAR_WIDTH = 240;
export const SIDEBAR_COLLAPSED_WIDTH = 72;
const SIDEBAR_BREAKPOINT_COLLAPSE = 1280;

interface NavItem {
  key: string;
  icon: string;
  label: string;
}

interface WebSidebarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
}

export function WebSidebar({ items, activeKey, onSelect }: WebSidebarProps) {
  const { theme, isDark } = useTheme();
  const { unreadCount } = useNotificationContext();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const isCollapsed = width < SIDEBAR_BREAKPOINT_COLLAPSE;
  const sidebarWidth = isCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH;

  if (Platform.OS !== 'web') return null;

  const userName = user?.profileData?.first_name || 'User';
  const userInitial = userName.charAt(0).toUpperCase();

  return (
    <View style={[styles.sidebar, {
      width: sidebarWidth,
      backgroundColor: isDark ? '#0d0d0d' : '#FFFFFF',
      borderRightColor: theme.border,
    }]}>
      <View style={[styles.logoSection, isCollapsed && styles.logoSectionCollapsed]}>
        <View style={styles.logoIcon}>
          <Feather name="home" size={20} color="#FFFFFF" />
        </View>
        {!isCollapsed ? (
          <Text style={styles.logoText}>Rhome</Text>
        ) : null}
      </View>

      <View style={styles.navSection}>
        {items.map((item) => {
          const isActive = activeKey === item.key;
          const showBadge = item.key === 'Messages' && unreadCount > 0;

          return (
            <SidebarNavItem
              key={item.key}
              item={item}
              isActive={isActive}
              isCollapsed={isCollapsed}
              showBadge={showBadge}
              badgeCount={unreadCount}
              onPress={() => onSelect(item.key)}
              theme={theme}
              isDark={isDark}
            />
          );
        })}
      </View>

      <View style={[styles.bottomSection, { borderTopColor: theme.border }]}>
        <Pressable
          style={[
            styles.userSection,
            isCollapsed && styles.userSectionCollapsed,
          ]}
          onPress={() => onSelect('Profile')}
        >
          <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
            <Text style={styles.avatarText}>{userInitial}</Text>
          </View>
          {!isCollapsed ? (
            <View style={styles.userInfo}>
              <Text style={[styles.userName, { color: theme.text }]} numberOfLines={1}>
                {userName}
              </Text>
              <Text style={[styles.userRole, { color: theme.textSecondary }]} numberOfLines={1}>
                {user?.role === 'host' ? 'Host' : 'Renter'}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

interface SidebarNavItemProps {
  item: NavItem;
  isActive: boolean;
  isCollapsed: boolean;
  showBadge: boolean;
  badgeCount: number;
  onPress: () => void;
  theme: any;
  isDark: boolean;
}

function SidebarNavItem({ item, isActive, isCollapsed, showBadge, badgeCount, onPress, theme, isDark }: SidebarNavItemProps) {
  const [isHovered, setIsHovered] = useState(false);

  const iconColor = isActive
    ? theme.primary
    : isHovered
      ? theme.text
      : theme.textSecondary;

  const bgColor = isActive
    ? (isDark ? 'rgba(255, 107, 107, 0.12)' : 'rgba(255, 107, 107, 0.08)')
    : isHovered
      ? (isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)')
      : 'transparent';

  return (
    <Pressable
      style={[
        styles.navItem,
        isCollapsed && styles.navItemCollapsed,
        { backgroundColor: bgColor },
        isActive && styles.navItemActive,
      ]}
      onPress={onPress}
      {...(Platform.OS === 'web'
        ? {
            onMouseEnter: () => setIsHovered(true),
            onMouseLeave: () => setIsHovered(false),
          }
        : {
            onHoverIn: () => setIsHovered(true),
            onHoverOut: () => setIsHovered(false),
          })}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={item.label}
    >
      <View style={styles.iconWrapper}>
        <Feather name={item.icon as any} size={20} color={iconColor} />
        {showBadge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {badgeCount > 99 ? '99+' : badgeCount}
            </Text>
          </View>
        ) : null}
      </View>
      {!isCollapsed ? (
        <Text
          style={[
            styles.navLabel,
            { color: iconColor },
            isActive && styles.navLabelActive,
          ]}
          numberOfLines={1}
        >
          {item.label}
        </Text>
      ) : null}
      {isActive ? (
        <View style={[
          styles.activeIndicator,
          isCollapsed && styles.activeIndicatorCollapsed,
        ]} />
      ) : null}
    </Pressable>
  );
}

export function WebSidebarLayout({ children, sidebarWidth }: { children: React.ReactNode; sidebarWidth?: number }) {
  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View style={[styles.contentArea, { marginLeft: sidebarWidth || SIDEBAR_WIDTH }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    bottom: 0,
    borderRightWidth: 1,
    zIndex: 200,
    flexDirection: 'column',
  },
  logoSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 32,
    gap: 12,
  },
  logoSectionCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  logoIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FF6B6B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FF6B6B',
    letterSpacing: -0.5,
  },
  navSection: {
    flex: 1,
    paddingHorizontal: 12,
    gap: 2,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 12,
    position: 'relative',
  },
  navItemCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  navItemActive: {},
  iconWrapper: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  navLabelActive: {
    fontWeight: '600',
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
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  activeIndicator: {
    position: 'absolute',
    left: 0,
    top: 8,
    bottom: 8,
    width: 3,
    backgroundColor: '#FF6B6B',
    borderRadius: 2,
  },
  activeIndicatorCollapsed: {
    left: 4,
  },
  bottomSection: {
    borderTopWidth: 1,
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  userSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 10,
  },
  userSectionCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 14,
    fontWeight: '600',
  },
  userRole: {
    fontSize: 12,
  },
  contentArea: {
    flex: 1,
  },
});
