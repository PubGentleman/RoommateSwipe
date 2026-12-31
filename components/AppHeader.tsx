import React, { ReactNode } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { a11yState } from '../utils/a11y';
import { palette, opaque, hitSlopFor, MIN_TEXT } from '../constants/tokens';
import { Feather } from './VectorIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { RhomeLogo } from './RhomeLogo';
import { useTheme } from '../hooks/useTheme';
import { useDiscoverEmbedded } from '../contexts/DiscoverEmbedContext';
import { useNativeRenterShell } from './NativeRenterChrome';
import { useHostMobileShell } from './host/HostChrome';

const DESKTOP_MAX_WIDTH = 1200;

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  mode?: 'tab' | 'back' | 'none';
  rightActions?: ReactNode;
  onBack?: () => void;
  onLogoPress?: () => void;
  role?: 'host' | 'renter';
  hideSeparator?: boolean;
  hideTitle?: boolean;
  bottomContent?: ReactNode;
}

export function AppHeader({
  title,
  subtitle,
  mode = 'tab',
  rightActions,
  onBack,
  onLogoPress,
  role = 'host',
  hideSeparator = false,
  hideTitle = false,
  bottomContent,
}: AppHeaderProps) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const isDiscoverEmbedded = useDiscoverEmbedded();
  const isDesktop = Platform.OS === 'web' && width >= 768;
  const inRenterShell = useNativeRenterShell();
  const inHostShell = useHostMobileShell();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigation.goBack();
    }
  };

  const handleLogoPress = () => {
    if (onLogoPress) {
      onLogoPress();
    } else {
      const parent = navigation.getParent?.();
      if (role === 'renter') {
        if (parent) parent.navigate('Discover');
        else { try { navigation.navigate('Discover'); } catch {} }
      } else {
        if (parent) parent.navigate('Dashboard', { screen: 'DashboardMain' });
        else { try { navigation.navigate('DashboardMain'); } catch {} }
      }
    }
  };

  const secondaryText = theme.textSecondary;
  const subtitleColor = theme.textSecondary;
  const separatorColor = theme.borderSubtle;
  const iconBtnBg = theme.surface2;

  if (Platform.OS === 'web') return null;
  // CTO-168: the native renter shell draws the logo / title / Pi top bar above every root tab screen, so a root tab
  // screen's own tab header would duplicate it. Pushed screens (back button) keep their header.
  if ((inRenterShell || inHostShell) && mode === 'tab') {
    const st = navigation.getState?.();
    if (!st || (st.index ?? 0) === 0) return null;
  }

  return (
    <View style={[styles.wrapper, { paddingTop: isDiscoverEmbedded ? 6 : insets.top + 10, backgroundColor: opaque(theme.headerBackground, theme.background || palette.darkBg) }]}>{/* R9: never see-through, so content can't scroll visibly under the title */}
      <View style={[styles.row, isDesktop && { maxWidth: DESKTOP_MAX_WIDTH, width: '100%', alignSelf: 'center' }]}>
        {mode === 'tab' ? (
          <Pressable onPress={handleLogoPress} hitSlop={8} style={styles.logoWrap} accessibilityRole="button" accessibilityLabel="Home">
            <RhomeLogo variant="icon-only" size="sm" />
          </Pressable>
        ) : mode === 'back' ? (
          <Pressable onPress={handleBack} hitSlop={hitSlopFor(36)} style={[styles.backBtn, { backgroundColor: iconBtnBg }]} accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="arrow-left" size={22} color={secondaryText} />
          </Pressable>
        ) : null}

        <View style={styles.titleWrap}>
          {title && !hideTitle ? <Text style={[styles.title, { color: theme.text }]} numberOfLines={1} accessibilityRole="header">{title}</Text> : null}
          {subtitle ? (
            <Text style={[styles.subtitle, { color: subtitleColor }]} numberOfLines={1}>{subtitle}</Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          {rightActions}
        </View>
      </View>

      {bottomContent ? (
        <View style={styles.bottomContent}>
          {bottomContent}
        </View>
      ) : null}

      {!hideSeparator ? <View style={[styles.separator, { backgroundColor: separatorColor }]} /> : null}
    </View>
  );
}

interface HeaderIconButtonProps {
  icon: string;
  onPress: () => void;
  badge?: boolean;
  color?: string;
  activeColor?: string;
  active?: boolean;
  /** Screen-reader name; defaults to a readable form of the icon name. */
  label?: string;
}

export function HeaderIconButton({ icon, onPress, badge, color, activeColor, active, label }: HeaderIconButtonProps) {
  const { theme } = useTheme();
  const iconColor = active ? (activeColor || palette.coral) : (color || theme.textSecondary);
  const iconBtnBg = theme.surface2;
  const iconBtnBorder = theme.borderSubtle;

  return (
    <Pressable onPress={onPress} hitSlop={hitSlopFor(36)} style={[styles.iconBtn, { backgroundColor: iconBtnBg, borderWidth: 1, borderColor: iconBtnBorder }]}
      accessibilityRole="button" accessibilityLabel={(label || icon.replace(/-/g, ' ')) + (badge ? ', new' : '')} {...a11yState({ selected: !!active })}>
      <Feather name={icon as any} size={18} color={iconColor} />
      {badge ? <View style={[styles.badge, { borderColor: theme.headerBackground }]} /> : null}
    </Pressable>
  );
}

interface HeaderActionButtonProps {
  label: string;
  icon?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
}

export function HeaderActionButton({ label, icon, onPress, variant = 'primary', disabled }: HeaderActionButtonProps) {
  const { theme } = useTheme();
  const secondaryBg = theme.surface2;
  const secondaryBorder = theme.borderSubtle;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...a11yState({ disabled: !!disabled })}
      hitSlop={6}
      style={[
        styles.actionBtn,
        variant === 'primary' && styles.actionBtnPrimary,
        variant === 'secondary' && [styles.actionBtnSecondary, { backgroundColor: secondaryBg, borderColor: secondaryBorder }],
        variant === 'ghost' && styles.actionBtnGhost,
        disabled ? { opacity: 0.4 } : null,
      ]}
    >
      {icon ? <Feather name={icon as any} size={14} color="#fff" /> : null}
      <Text style={[
        styles.actionBtnText,
        variant === 'ghost' && { color: palette.coral },
      ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    zIndex: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 10,
  },
  logoWrap: {
    marginRight: 2,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  titleWrap: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: MIN_TEXT,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  bottomContent: {
    paddingBottom: 14,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: palette.coral,
    borderWidth: 1.5,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  actionBtnPrimary: {
    backgroundColor: palette.coralDeep, // M1: white text 5.47:1 (was palette.coral, 2.80:1)
  },
  actionBtnSecondary: {
    borderWidth: 1,
  },
  actionBtnGhost: {
    backgroundColor: 'transparent',
  },
  actionBtnText: {
    fontSize: MIN_TEXT,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});


