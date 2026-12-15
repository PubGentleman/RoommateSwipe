import { StackActions } from '@react-navigation/native';

/**
 * Leave the host "create listing" wizard after a successful publish (Dec 14 2026).
 *
 * The old code did getParent().navigate('Listings'). For an individual host the app opens on the
 * Listings tab, and the wizard is pushed on the Listings stack, so navigating the tab navigator to
 * the tab it is already on did nothing and the host stayed on the Review step (the listing was live).
 *
 * This pops the wizard off its own stack (so Back never returns to a published Review), then shows
 * the host's Listings (MyListings). When the wizard runs inside the phone host tabs on web it goes to
 * MyListings the same way; on the desktop web root stack it opens the new listing's detail page
 * (or My Listings), replacing the wizard's history entry so browser Back skips the published wizard.
 * Every step is wrapped so a navigation problem never turns a published listing
 * into an error.
 */
type Nav = any;

function routeNames(nav: Nav): string[] {
  try {
    const st = nav?.getState?.();
    if (Array.isArray(st?.routeNames)) return st.routeNames;
    if (Array.isArray(st?.routes)) return st.routes.map((r: any) => r?.name);
  } catch { /* ignore */ }
  return [];
}

function chain(navigation: Nav): Nav[] {
  const out: Nav[] = [];
  let cur = navigation;
  for (let i = 0; i < 6 && cur; i++) {
    out.push(cur);
    try { cur = cur.getParent?.(); } catch { cur = null; }
  }
  return out;
}

/** True when this navigator is one of the phone host tab stacks (Listings or Dashboard). */
function isHostTabStack(nav: Nav): boolean {
  const names = routeNames(nav);
  return names.includes('MyListings') || names.includes('DashboardMain');
}

export function leaveListingWizardAfterPublish(
  navigation: Nav,
  opts: { listingId?: string | null; platform?: string } = {},
): void {
  const listingId = opts.listingId ?? null;
  const navs = chain(navigation);
  const tabNav = navs.find((n) => {
    const names = routeNames(n);
    return names.includes('Listings') && names.includes('Dashboard');
  });

  if (isHostTabStack(navigation) || tabNav) {
    // Pop the wizard (and anything above the stack root) off its stack.
    try {
      const st = navigation.getState?.();
      if ((st?.index ?? 0) > 0) navigation.dispatch(StackActions.popToTop());
      else if (!isHostTabStack(navigation) && navigation.canGoBack?.()) navigation.goBack();
    } catch { /* ignore */ }
    if (tabNav) {
      try {
        tabNav.navigate('Listings', { screen: 'MyListings' });
        return;
      } catch { /* fall through */ }
    }
    try { navigation.navigate('MyListings'); return; } catch { /* fall through */ }
  }

  // Desktop web root stack. Replace (not push) the wizard's history entry, so browser Back does not
  // return to the published wizard on Review with the draft still filled in.
  const swap = (name: string, params?: any) => {
    try {
      if (typeof navigation.replace === 'function') { navigation.replace(name, params); return true; }
    } catch { /* fall through */ }
    try {
      if (typeof (StackActions as any).replace === 'function' && typeof navigation.dispatch === 'function') {
        navigation.dispatch(StackActions.replace(name, params));
        return true;
      }
    } catch { /* fall through */ }
    try { navigation.navigate(name, params); return true; } catch { return false; }
  };
  if (listingId && swap('WebHostListingDetail', { id: listingId, listingId })) return;
  if (swap('WebMyListings')) return;
  try { if (navigation.canGoBack?.()) navigation.goBack(); } catch { /* ignore */ }
}
