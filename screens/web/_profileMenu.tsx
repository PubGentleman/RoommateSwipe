import React, { useState } from 'react';
import { Platform, View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useAdminRole } from '../../hooks/useAdminRole';
import { useModeActions } from '../../hooks/useModeActions';
import { profileMenuFor, resolveAppRole } from '../../utils/roleAccess';
import { isSoloWholeApartmentMode } from '../../utils/wholeApartment';
import { getMyProfile } from '../../services/profileService';
import { B1, D3Card, D3SkeletonCard, focusRingWeb } from '../../components/d3/batch1Tokens';
import { HostToRenterQuickSetupModal, hasRenterQuickProfile } from '../../components/roleSwitch/HostToRenterQuickSetupModal';
import { persistRoleSwitch } from '../../services/roleSwitchService';

type IconName = React.ComponentProps<typeof Feather>['name'];

function MenuRow({
  label,
  icon,
  onPress,
  testID,
  last = false,
  destructive = false,
  disabled = false,
  helperBadge,
}: {
  label: string;
  icon?: string;
  onPress: () => void;
  testID?: string;
  last?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  helperBadge?: string;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ hovered, pressed, focused }: any) => [
        s.row,
        !last && s.rowHairline,
        hovered && !disabled && { backgroundColor: B1.coralTint },
        pressed && !disabled && { opacity: 0.85 },
        disabled && { opacity: 0.5 },
        focused && focusRingWeb,
      ]}
    >
      {icon ? <Feather name={icon as IconName} size={18} color={destructive ? B1.link : B1.inkSecondary} /> : null}
      <Text style={[s.rowLabel, destructive && { color: B1.link }]}>{label}</Text>
      {helperBadge ? <Text style={s.helperBadge}>{helperBadge}</Text> : null}
      <Feather name="chevron-right" size={18} color={destructive ? B1.link : B1.inkSecondary} />
    </Pressable>
  );
}

/**
 * Screen 4 — D3 Role-aware Profile Menu.
 * Grouped white 16px cards, 48px rows, hairlines, standardized "Switch to hosting" / "Switch to renting",
 * and #C62F28 Sign out.
 */
export function ProfileMenu({
  loading = false,
  disabledKeys = [],
}: {
  loading?: boolean;
  disabledKeys?: string[];
} = {}) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { whoami } = useAdminRole();
  const { canSwitchMode, switchTo, becomeHost, signOut } = useModeActions();
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);

  if (loading) {
    return (
      <View style={{ gap: 16 }} testID="profile-menu-loading">
        <D3SkeletonCard height={180} />
        <D3SkeletonCard height={148} />
        <D3SkeletonCard height={196} />
      </View>
    );
  }

  const role = resolveAppRole(user);
  // Menu keys are web route names; native stacks use their own names.
  const NATIVE_KEYS: Record<string, string> = {
    WebProfileQuestionnaire: 'ProfileQuestionnaire',
    WebMatchPriorities: 'MatchPriorities',
    WebLifestyleQuestions: 'LifestyleQuestions',
    WebVerification: 'Verification',
    WebSavedListings: 'Saved',
    WebMyInterests: 'MyInterests',
    WebInviteFriends: 'InviteFriends',
    WebSettings: 'Settings',
    WebNotificationPreferences: 'NotificationPreferences',
    WebPrivacySecurity: 'PrivacySecurity',
    WebMyListings: 'MyListings',
    WebHostInquiries: 'Inquiries',
    WebHostSubscription: 'HostSubscription',
    WebBillingHistory: 'BillingHistory',
    WebAdmin: 'Admin',
  };
  const go = (k: string) => {
    const target = Platform.OS === 'web' ? k : (NATIVE_KEYS[k] || k);
    try { navigation.navigate(target as any); } catch { /* no-op */ }
  };
  // Solo whole-apartment renters don't see roommate-only items (Match priorities, Lifestyle questions).
  const wholeOnlyHidden = role === 'renter' && isSoloWholeApartmentMode(user) ? ['WebMatchPriorities', 'WebLifestyleQuestions'] : [];
  const sections = profileMenuFor(role, !!whoami?.role)
    .map((sec) => ({ ...sec, links: sec.links.filter((l) => !wholeOnlyHidden.includes(l.key)) }))
    .filter((sec) => sec.links.length > 0);

  const handleSwitchToRenting = async () => {
    if (!user?.id) return;
    try {
      const me = await getMyProfile(user.id);
      if (!hasRenterQuickProfile(me?.profile)) {
        setQuickSetupOpen(true);
        return;
      }
    } catch { /* fall through to switch */ }
    await switchTo('renter');
  };

  const handleSwitchRole = () => {
    if (role === 'host') {
      void handleSwitchToRenting();
      return;
    }
    if (canSwitchMode) {
      void switchTo('host');
    } else {
      void becomeHost();
    }
  };

  return (
    <View style={{ gap: 16 }} testID="profile-menu">
      {sections.map((sec) => {
        const isAccountSection = sec.title === 'Account';
        return (
          <D3Card key={sec.title} style={s.groupCard}>
            <Text style={s.groupTitle}>{sec.title}</Text>
            <View>
              {sec.links.map((item, idx) => {
                const isLast = !isAccountSection && idx === sec.links.length - 1;
                const isDisabled = disabledKeys.includes(item.key);
                return (
                  <MenuRow
                    key={item.key}
                    label={item.label}
                    icon={item.icon}
                    onPress={() => go(item.key)}
                    testID={`profile-menu-${item.key}`}
                    last={isLast}
                    disabled={isDisabled}
                  />
                );
              })}
              {isAccountSection && (role === 'renter' || role === 'host') ? (
                <>
                  <MenuRow
                    label={role === 'host' ? 'Switch to renting' : 'Switch to hosting'}
                    icon="repeat"
                    onPress={handleSwitchRole}
                    testID="profile-menu-switch-role"
                  />
                  <MenuRow
                    label="Sign out"
                    icon="log-out"
                    onPress={() => { void signOut(); }}
                    testID="profile-menu-sign-out"
                    destructive
                    last
                  />
                </>
              ) : null}
            </View>
          </D3Card>
        );
      })}

      <HostToRenterQuickSetupModal
        visible={quickSetupOpen}
        userId={user?.id}
        onClose={() => setQuickSetupOpen(false)}
        onCompleted={async () => {
          // Server already saved the renter profile; persist active_mode, then land on Places.
          if (user?.id) await persistRoleSwitch(user.id, 'renter');
          setQuickSetupOpen(false);
          await switchTo('renter');
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  groupCard: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    gap: 4,
  },
  groupTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: B1.ink,
    marginBottom: 4,
    fontFamily: B1.fontHeading,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  rowHairline: {
    borderBottomWidth: 1,
    borderBottomColor: B1.hairline,
  },
  rowLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  helperBadge: {
    fontSize: 14,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
});
