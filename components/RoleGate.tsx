import React, { useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_HOME_WEB, canAccessRoute, resolveAppRole } from '../utils/roleAccess';

/** Shown when a signed-in user opens a screen that belongs to another role (typed URL, old link, stale tab). */
function WrongRole({ home }: { home: string }) {
  const navigation = useNavigation<any>();
  const go = () => { try { navigation.reset({ index: 0, routes: [{ name: home }] }); } catch { /* no-op */ } };
  return (
    <View testID="role-denied" style={{ flex: 1, minHeight: 480, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      <Text style={{ fontSize: 20, fontWeight: '700', color: '#0F172A', textAlign: 'center' }}>This page is not part of your account type</Text>
      <Text style={{ fontSize: 15, color: '#475569', textAlign: 'center', maxWidth: 420 }}>
        Your account sees a different set of pages. Use the menu to continue.
      </Text>
      <Pressable
        onPress={go}
        accessibilityRole="button"
        accessibilityLabel="Go to your home page"
        style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 10, backgroundColor: '#FF6B6B' }}
      >
        <Text style={{ color: '#0F172A', fontWeight: '700' }}>Go to my home page</Text>
      </Pressable>
    </View>
  );
}

function RedirectToRenterListing(props: any) {
  const navigation = useNavigation<any>();
  const params = props?.route?.params || {};
  const listingId = params.listingId || params.propertyId || params.id;
  useEffect(() => {
    if (!listingId) return;
    try { navigation.replace('WebListingDetail', { listingId }); } catch {
      try { navigation.navigate('WebListingDetail', { listingId }); } catch { /* no-op */ }
    }
  }, [listingId, navigation]);
  if (!listingId) return <WrongRole home={ROLE_HOME_WEB.renter} />;
  return null;
}

const cache = new Map<string, React.ComponentType<any>>();

/**
 * Wraps a signed-in web route so only the roles in utils/roleAccess may open it (frontend half of role separation;
 * the database enforces the same split, see fixes/13_role_authorization.sql). Routes that are open to every role are
 * returned unchanged. Wrapped components are cached so React Navigation never remounts them on re-render.
 */
export function roleScreen(name: string, Screen: React.ComponentType<any>): React.ComponentType<any> {
  if (canAccessRoute('renter', name) && canAccessRoute('host', name) && canAccessRoute('agent', name) && canAccessRoute('company', name)) {
    return Screen;
  }
  const key = name;
  const hit = cache.get(key);
  if (hit && (hit as any).__inner === Screen) return hit;
  const Guarded: React.ComponentType<any> = (props) => {
    const { user } = useAuth();
    const role = resolveAppRole(user);
    // A host's /listing/:id link opened by a renter goes to the renter view /l/:id instead of a dead end.
    if (user && name === 'WebHostListingDetail' && !canAccessRoute(role, name)) return <RedirectToRenterListing {...props} />;
    if (user && !canAccessRoute(role, name)) return <WrongRole home={ROLE_HOME_WEB[role]} />;
    return <Screen {...props} />;
  };
  (Guarded as any).__inner = Screen;
  Guarded.displayName = `RoleGate(${name})`;
  cache.set(key, Guarded);
  return Guarded;
}
