import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  AGENT_COMPANY_ENABLED, HOST_TABS, HOST_TAB_LABELS, HOST_WEB_NAV, RENTER_TABS, RENTER_TAB_LABELS, RENTER_WEB_NAV,
  ROLE_HOME_WEB, canAccessRoute, isHostSide, isHostTypeSelectable, resolveAppRole, routeRoles, visibleTabs,
} from '../utils/roleAccess';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('resolveAppRole', () => {
  it('defaults to renter', () => {
    expect(resolveAppRole(null)).toBe('renter');
    expect(resolveAppRole({ role: 'renter' })).toBe('renter');
    expect(resolveAppRole({ role: 'admin' })).toBe('renter');
  });
  it('host, with the renter-mode switch', () => {
    expect(resolveAppRole({ role: 'host', hostType: 'individual' })).toBe('host');
    expect(resolveAppRole({ role: 'host', hostType: 'individual', activeMode: 'renter' })).toBe('renter');
    expect(resolveAppRole({ role: 'renter', activeMode: 'host' })).toBe('host');
  });
  it('agent and company are host-side only and ignore the mode switch', () => {
    expect(resolveAppRole({ role: 'host', hostType: 'agent', activeMode: 'renter' })).toBe('agent');
    expect(resolveAppRole({ role: 'host', hostType: 'company' })).toBe('company');
    expect(resolveAppRole({ role: 'company' })).toBe('company');
    expect(isHostSide('agent') && isHostSide('company') && isHostSide('host')).toBe(true);
    expect(isHostSide('renter')).toBe(false);
  });
  it('matches the old getInitialRoute behaviour (HostTabs vs RenterTabs) for every combination', () => {
    const old = (u: any) => {
      if (u.hostType === 'agent' || u.hostType === 'company') return 'HostTabs';
      if (u.role === 'host') return u.activeMode === 'renter' ? 'RenterTabs' : 'HostTabs';
      if (u.activeMode === 'host') return 'HostTabs';
      return 'RenterTabs';
    };
    for (const role of ['renter', 'host', 'admin'])
      for (const hostType of [undefined, 'individual', 'agent', 'company'])
        for (const activeMode of [undefined, 'renter', 'host']) {
          const u = { role, hostType, activeMode };
          expect(isHostSide(resolveAppRole(u)) ? 'HostTabs' : 'RenterTabs').toBe(old(u));
        }
  });
});

describe('exact navigation per role', () => {
  it('renter nav is exactly Discover, Groups, Messages, Profile (Explore + Roommates merged into Discover)', () => {
    // CTO-168 (Errol): Rooms / Roommates / Groups / Messages.
    expect([...RENTER_TABS]).toEqual(['Discover', 'Roommates', 'Groups', 'Messages']);
    expect(RENTER_TABS.map((t) => RENTER_TAB_LABELS[t])).toEqual(['Places', 'Roommates', 'Groups', 'Messages']);
    expect(RENTER_WEB_NAV.map((i) => i.label)).toEqual(['Places', 'Roommates', 'Groups', 'Messages']);
  });
  it('host bottom bar is exactly Dashboard, My Listings, Inquiries, Messages, Profile (web nav: Inquiries instead of Applications)', () => {
    expect([...HOST_TABS]).toEqual(['Dashboard', 'Roommates', 'Groups', 'Messages']);
    expect(HOST_TABS.map((t) => HOST_TAB_LABELS[t])).toEqual(['Dashboard', 'Roommates', 'Groups', 'Messages']);
    expect(HOST_WEB_NAV.map((i) => i.label)).toEqual(['Dashboard', 'Roommates', 'Groups', 'Messages']);
    expect(HOST_WEB_NAV.map((i) => i.key)).toContain('WebHostDashboard');
  });
  it('each role lands on a page that is in its own nav and that it may open', () => {
    // CTO-168: the renter home stays WebDiscover (/discover), which is the Rooms feed (WebExplore is its /explore alias).
    expect(ROLE_HOME_WEB.renter).toBe('WebDiscover');
    expect(RENTER_WEB_NAV.map((i) => i.key)).toContain('WebExplore');
    expect(HOST_WEB_NAV.map((i) => i.key)).toContain(ROLE_HOME_WEB.host);
    for (const role of ['renter', 'host', 'agent', 'company'] as const) expect(canAccessRoute(role, ROLE_HOME_WEB[role])).toBe(true);
  });
  it('web nav items are reachable by their own role and not the other role’s feature pages', () => {
    for (const i of RENTER_WEB_NAV) expect(canAccessRoute('renter', i.key)).toBe(true);
    for (const i of HOST_WEB_NAV) expect(canAccessRoute('host', i.key)).toBe(true);
    expect(canAccessRoute('host', 'WebRoommates')).toBe(false);
    expect(canAccessRoute('host', 'WebGroups')).toBe(false);
    expect(canAccessRoute('renter', 'WebMyListings')).toBe(false);
    expect(canAccessRoute('renter', 'WebApplications')).toBe(false);
  });
  it('visibleTabs keeps only the role tabs, in the role order, and drops hidden-but-registered ones', () => {
    const routes = ['Pi', 'Messages', 'Events', 'Profile', 'Discover', 'Explore', 'Saved', 'Groups', 'Roommates', 'Admin', 'MyGroup'].map((name) => ({ name }));
    expect(visibleTabs(routes, RENTER_TABS).map((r) => r.name)).toEqual([...RENTER_TABS]);
    expect(visibleTabs([{ name: 'Groups' }, { name: 'Listings' }, { name: 'Messages' }, { name: 'Dashboard' }], HOST_TABS).map((r) => r.name)).toEqual(['Dashboard', 'Groups', 'Messages']);
  });
});

describe('route guard table', () => {
  it('renters cannot open host tools; hosts cannot open renter tools; agent/company screens are role-only', () => {
    for (const r of ['WebHostDashboard', 'WebMyListings', 'WebCreateListing', 'WebHostInquiries', 'WebBoostManagement', 'WebHostBrowseRenters'])
      expect([canAccessRoute('renter', r), canAccessRoute('host', r)]).toEqual([false, true]);
    for (const r of ['WebRoommates', 'WebGroups', 'WebMyGroup', 'WebRoommateDetail', 'WebOpenGroups', 'WebSavedSearches'])
      expect([canAccessRoute('renter', r), canAccessRoute('host', r), canAccessRoute('agent', r)]).toEqual([true, false, false]);
    expect([canAccessRoute('host', 'WebAgentGroups'), canAccessRoute('agent', 'WebAgentGroups'), canAccessRoute('renter', 'WebAgentGroups')]).toEqual([false, true, false]);
    expect([canAccessRoute('host', 'WebCompanyTeam'), canAccessRoute('company', 'WebCompanyTeam')]).toEqual([false, true]);
  });
  it('shared and onboarding routes stay open to every role', () => {
    for (const r of ['WebMessages', 'WebProfile', 'WebSettings', 'WebListingDetail', 'WebExplore', 'WebHostOnboarding', 'WebHostPublicProfile',
      'WebAcceptGroupInvite', 'WebChat', 'WebAdmin']) {
      expect(routeRoles(r)).toBeNull();
      for (const role of ['renter', 'host', 'agent', 'company'] as const) expect(canAccessRoute(role, r)).toBe(true);
    }
  });
  it('every guarded route is registered in the signed-in stack through roleScreen()', () => {
    const src = read('navigation/RootNavigator.tsx');
    const signedIn = src.slice(src.indexOf('<Stack.Screen name="Main" component={MainScreen} />'));
    const table = read('utils/roleAccess.ts');
    const guarded = [...table.matchAll(/names\(`([^`]*)`\)/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean));
    expect(guarded.length).toBeGreaterThan(60);
    for (const name of guarded) {
      expect(signedIn, name).toContain(`<Stack.Screen name="${name}" component={roleScreen('${name}', `);
    }
  });
});

describe('agent / company stay hidden in the beta', () => {
  it('flag is off and the pickers hide them', () => {
    expect(AGENT_COMPANY_ENABLED).toBe(false);
    expect(isHostTypeSelectable('agent')).toBe(false);
    expect(isHostTypeSelectable('company')).toBe(false);
    expect(isHostTypeSelectable('renter') && isHostTypeSelectable('host') && isHostTypeSelectable('individual')).toBe(true);
  });
  it('web sign-up, web host onboarding, native sign-up and native host-type pickers all use the helper', () => {
    expect(read('screens/web/WebSignUpScreen.tsx')).toContain('ROLES.filter((r) => isHostTypeSelectable(r.key))');
    // Dec 27 2026 (Errol): host onboarding now offers the four host roles (Live-in Host, Landlord / Owner, Licensed Agent, Management Company).
    expect(read('screens/web/WebHostOnboardingScreen.tsx')).toContain('HOST_LISTING_ROLES.map(');
    expect(read('screens/host/onboarding/HostTypeSelectScreen.tsx')).toContain('HOST_LISTING_ROLES.map(');
    expect(read('screens/auth/SignUpFlow.tsx')).toContain('ACCOUNT_TYPES.filter((type) => isHostTypeSelectable(type.id))');
  });
  it('their screens and tab sets still exist (code paths intact)', () => {
    expect(read('navigation/HostTabNavigator.tsx')).toContain("hostType === 'agent'");
    expect(read('navigation/HostTabNavigator.tsx')).toContain("hostType === 'company'");
    expect(read('navigation/RootNavigator.tsx')).toContain("roleScreen('WebAgentGroups'");
    expect(read('navigation/RootNavigator.tsx')).toContain("roleScreen('WebCompanyDashboard'");
  });
});

describe('navigators use the single role module', () => {
  it('renter tabs: Discover + legacy aliases always registered; only RENTER_TABS are drawn', () => {
    const src = read('navigation/RenterTabNavigator.tsx');
    for (const t of ['Discover', 'Explore', 'Roommates', 'Groups', 'Messages', 'Profile'])
      expect(src).toMatch(new RegExp(`^      <Tab\\.Screen name="${t}" component=`, 'm'));
    // Wave 1 (CTO-65): the drawn order is RENTER_TABS, minus Roommates for whole-apartment renters (renterTabsFor).
    expect(src).toContain('visibleTabs(state.routes, tabOrder)');
    expect(src).toContain('renterTabsFor(tabUser?.profileData?.apartment_search_type, tabUser?.profileData?.listing_type_preference)');
    expect(src).not.toContain('{showRoommates ? (\n        <Tab.Screen name="Groups"');
  });
  it('host tabs: no renter Roommates screen; only HOST_TABS drawn for individual hosts', () => {
    const src = read('navigation/HostTabNavigator.tsx');
    expect(src).not.toMatch(/\bRoommatesScreen\b/);
    expect(src).toContain('hostType === \'agent\' || hostType === \'company\' ? undefined : HOST_TABS');
    expect(src).toContain('<Tab.Screen name="Inquiries" component={HostInquiriesTab} />');
    expect(src).not.toContain('name="Applications"');
    // Dec 14 2026: Dashboard visible for individual hosts, app still opens on Listings; agent/company unchanged.
    expect(src).toContain('initialRouteName="Dashboard"');
    expect(src).toContain('<Tab.Screen name="Dashboard" component={HostDashboardTab} />\n      <Tab.Screen name="Roommates" component={HostRoommatesTab} />\n      <Tab.Screen name="Groups" component={HostGroupsScreenTab} />\n      <Tab.Screen name="Messages" component={HostMessagesTab} />');
  });
  it('web host sidebar shows only HOST_WEB_NAV; getInitialRoute and the web shells use resolveAppRole', () => {
    const shell = read('screens/web/host/_shell.tsx');
    expect(shell).toContain('HOST_WEB_NAV.map');
    for (const old of ['Browse Renters', 'Group Matches', 'Listing Performance', 'Billing History']) expect(shell).not.toContain(old);
    expect(read('contexts/AuthContext.tsx')).toContain('isHostSide(resolveAppRole(user))');
    expect(read('screens/web/_shell.tsx')).toContain('resolveAppRole(');
    expect(read('components/WebSidebar.tsx')).toContain('resolveAppRole(user)');
  });
});

describe('Groups: platform-wide list exposes minimal info only', () => {
  it('browse screens use the RPC list, not groups/group_members select(*)', async () => {
    for (const f of ['screens/web/WebGroupsScreen.tsx', 'screens/web/WebOpenGroupsScreen.tsx']) {
      const src = read(f);
      expect(src).toContain('getOpenGroupsPublic()');
      expect(src).not.toMatch(/\bgetGroups\(/);
    }
  });
  it('the RPC draft returns only minimal columns and is authenticated-only', () => {
    const sql = read('supabase/drafts/fixes/14_open_groups_public_list.sql');
    const body = sql.slice(sql.indexOf('create or replace function'), sql.indexOf('revoke all'));
    for (const c of ['g.name', 'g.city', 'g.state', 'g.budget_min', 'g.budget_max', 'g.move_in_date', 'max_members', 'member_count']) expect(body).toContain(c);
    for (const bad of ['description', 'created_by', 'photo_url', 'user_id', 'email', 'phone', 'last_name', 'address', 'invite']) expect(body).not.toContain(bad);
    expect(sql).toContain('revoke all on function public.list_open_groups(text) from public, anon;');
    expect(sql).toContain('grant execute on function public.list_open_groups(text) to authenticated;');
    expect(sql).toContain('not coalesce(g.is_archived, false)');
  });
  it('the client wrapper calls the RPC and nothing else', () => {
    const src = read('services/groupService.ts');
    const fn = src.slice(src.indexOf('export async function getOpenGroupsPublic'), src.indexOf('export async function getGroup(id'));
    expect(fn).toContain("supabase.rpc('list_open_groups', { p_city: city ?? null })");
    expect(fn).not.toContain('.from(');
  });
});

describe('backend role authorization draft (13)', () => {
  const sql = read('supabase/drafts/fixes/13_role_authorization.sql');
  it('adds restrictive host-only policies on listings and role helpers', () => {
    for (const cmd of ['insert', 'update', 'delete']) expect(sql).toContain(`as restrictive for ${cmd} to authenticated`);
    expect(sql).toContain('create or replace function public.current_app_role()');
    expect(sql).toContain('create or replace function public.require_renter()');
  });
  it('does not touch SELECT policies and has a rollback', () => {
    expect(sql).not.toMatch(/for select/);
    expect(read('supabase/drafts/fixes/13_role_authorization.rollback.sql')).toContain('drop function if exists public.current_app_role()');
  });
});
