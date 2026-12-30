import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useAdminRole } from '../../hooks/useAdminRole';
import { useModeActions } from '../../hooks/useModeActions';
import { profileMenuFor, resolveAppRole } from '../../utils/roleAccess';
import { notify } from './_actions';
import { isSoloWholeApartmentMode } from '../../utils/wholeApartment';
import { C, Card, H3 } from './_shell';

type IconName = React.ComponentProps<typeof Feather>['name'];

function MenuRow({ label, icon, onPress, testID }: { label: string; icon: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="link"
      style={({ hovered }: any) => [
        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10 },
        hovered ? { backgroundColor: C.bg2 } : null,
      ]}
    >
      <Feather name={icon as IconName} size={16} color={C.ink2} />
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: C.ink }}>{label}</Text>
      <Feather name="chevron-right" size={18} color={C.ink4} />
    </Pressable>
  );
}

/**
 * Everything that is not one of the role's tabs, reached from Profile. The lists come from utils/roleAccess (profileMenuFor),
 * the same module that defines the tabs and the route guard, so a link a role cannot open never shows up here.
 */
export function ProfileMenu() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { whoami } = useAdminRole();
  const { canSwitchMode, switchTo, becomeHost, signOut } = useModeActions();
  const role = resolveAppRole(user);
  const go = (k: string) => { try { navigation.navigate(k as any); } catch { /* no-op */ } };
  // CTO-69 Wave 2: solo whole-apartment renters don't see roommate-only items (Match priorities, Lifestyle questions).
  const wholeOnlyHidden = role === 'renter' && isSoloWholeApartmentMode(user) ? ['WebMatchPriorities', 'WebLifestyleQuestions'] : [];
  const sections = profileMenuFor(role, !!whoami?.role)
    .map((sec) => ({ ...sec, links: sec.links.filter((l) => !wholeOnlyHidden.includes(l.key)) }))
    .filter((sec) => sec.links.length > 0);
  const modeRow = role === 'host'
    ? (canSwitchMode ? { label: 'Switch to Renter', onPress: () => switchTo('renter') } : null)
    : canSwitchMode ? { label: 'Switch to Host', onPress: () => switchTo('host') } : { label: 'Become a Host', onPress: becomeHost };
  return (
    <View style={{ gap: 24 }} testID="profile-menu">
      {sections.map((sec) => (
        <Card key={sec.title}>
          <H3 style={{ marginBottom: 8 }}>{sec.title}</H3>
          {sec.links.map((l) => <MenuRow key={l.key} label={l.label} icon={l.icon} onPress={() => go(l.key)} testID={`menu-${l.key}`} />)}
          {(sec.title === 'Settings & Support' || sec.title === 'Account') ? (
            <>
              {modeRow ? <MenuRow label={modeRow.label} icon="refresh-cw" onPress={modeRow.onPress} testID="menu-switch-mode" /> : null}
              <MenuRow label="Sign out" icon="log-out" onPress={signOut} testID="menu-sign-out" />
            </>
          ) : null}
        </Card>
      ))}
    </View>
  );
}
