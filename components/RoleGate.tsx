import React, { useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_HOME_WEB, canAccessRoute, resolveAppRole } from '../utils/roleAccess';
import { listingIdFromPath } from '../utils/listingPath';

/** Shown when a signed-in user opens a screen that belongs to another role (typed URL, old link, stale tab). */
import { palette } from '../constants/tokens';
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
        style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 10, backgroundColor: palette.coral }}
      >
        <Text style={{ color: '#0F172A', fontWeight: '700' }}>Go to my home page</Text>
      </Pressable>
    </View>
  );
}

function RedirectToRenterListing(props: any) {
  const navigation = useNavigation<any>();
  const params = props?.route?.params || {};
  const fromUrl = typeof window !== 'undefined' ? listingIdFromPath(window.location?.pathname) : undefined;
  const listingId = params.listingId || params.propertyId || params.id || fromUrl;
  useEffect(() => {
    if (!listingId) return;
    let done = false;
    const go = () => {
      try { navigation.replace('WebListingDetail', { listingId }); done = true; return; } catch { /* try navigate */ }
      try { navigation.navigate('WebListingDetail', { listingId }); done = true; } catch { /* fall back below */ }
    };
    go();
    // Direct load: the navigator can ignore replace/navigate before it is ready. Retry, then fall back to a URL change.
    const t1 = setTimeout(() => {
      if (typeof window === 'undefined') return;
      if (!/\/listing\//.test(window.location.pathname)) return;
      go();
    }, 300);
    const t2 = setTimeout(() => {
      if (typeof window === 'undefined') return;
      if (!/\/listing\//.test(window.location.pathname)) return;
      window.location.replace('/l/' + encodeURIComponent(String(listingId)) + (window.location.search || ''));
    }, 1200);
    return () => { clearTimeout(t1); clearTimeout(t2); void done; };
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
