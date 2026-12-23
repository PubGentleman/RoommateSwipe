import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { leaveListingWizardAfterPublish } from '../utils/leaveListingWizard';

vi.mock('@react-navigation/native', () => ({
  StackActions: { popToTop: () => ({ type: 'POP_TO_TOP' }), replace: (name: string, params?: any) => ({ type: 'REPLACE', payload: { name, params } }) },
}));

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

/** Minimal navigator stand-in that records what happened. */
function makeNav(routeNames: string[], index: number, parent?: any) {
  const calls: any[] = [];
  const nav: any = {
    calls,
    getState: () => ({ routeNames, index, routes: routeNames.slice(0, index + 1).map((name) => ({ name })) }),
    getParent: () => parent,
    dispatch: (a: any) => calls.push(['dispatch', a.type]),
    navigate: (...args: any[]) => calls.push(['navigate', ...args]),
    canGoBack: () => index > 0,
    goBack: () => calls.push(['goBack']),
  };
  return nav;
}

const tabs = () => makeNav(['Dashboard', 'Listings', 'Applications', 'Messages', 'Profile'], 1);

describe('publish leaves the Review step (Dec 14 2026)', () => {
  it('wizard opened from the Listings tab: pops the wizard and shows My Listings (old code navigated to the already-focused Listings tab and stayed on Review)', () => {
    const t = tabs();
    const listingsStack = makeNav(['MyListings', 'CreateEditListing', 'HostListingDetail'], 1, t);
    leaveListingWizardAfterPublish(listingsStack, { listingId: 'abc' });
    expect(listingsStack.calls).toContainEqual(['dispatch', 'POP_TO_TOP']);
    expect(t.calls).toContainEqual(['navigate', 'Listings', { screen: 'MyListings' }]);
  });

  it('wizard opened from the Dashboard tab: pops the Dashboard stack and switches to Listings', () => {
    const t = tabs();
    const dashStack = makeNav(['DashboardMain', 'CreateEditListing'], 1, t);
    leaveListingWizardAfterPublish(dashStack, { listingId: 'abc' });
    expect(dashStack.calls).toContainEqual(['dispatch', 'POP_TO_TOP']);
    expect(t.calls).toContainEqual(['navigate', 'Listings', { screen: 'MyListings' }]);
  });

  it('desktop web root stack: opens the new listing detail and does not pop the root stack', () => {
    const webRoot = makeNav(['WebHostDashboard', 'WebCreateListing', 'WebHostListingDetail', 'WebMyListings'], 1);
    leaveListingWizardAfterPublish(webRoot, { listingId: 'abc' });
    expect(webRoot.calls).not.toContainEqual(['dispatch', 'POP_TO_TOP']);
    // Replaces the wizard history entry so browser Back doesn't return to the published Review.
    expect(webRoot.calls).toContainEqual(['dispatch', 'REPLACE']);
    expect(webRoot.calls.some((c: any) => c[0] === 'navigate')).toBe(false);
  });

  it('desktop web without an id: goes to My Listings (replacing the wizard entry)', () => {
    const webRoot = makeNav(['WebHostDashboard', 'WebCreateListing', 'WebMyListings'], 1);
    leaveListingWizardAfterPublish(webRoot, {});
    expect(webRoot.calls).toContainEqual(['dispatch', 'REPLACE']);
  });

  it('desktop web: uses navigation.replace when the stack navigation provides it', () => {
    const webRoot = makeNav(['WebHostDashboard', 'WebCreateListing', 'WebHostListingDetail'], 1);
    webRoot.replace = (...args: any[]) => webRoot.calls.push(['replace', ...args]);
    leaveListingWizardAfterPublish(webRoot, { listingId: 'abc' });
    expect(webRoot.calls).toEqual([['replace', 'WebHostListingDetail', { listingId: 'abc' }]]);
  });

  it('a navigation error never throws back into the publish handler', () => {
    const broken: any = { getState: () => { throw new Error('x'); }, getParent: () => { throw new Error('y'); }, navigate: () => { throw new Error('z'); } };
    expect(() => leaveListingWizardAfterPublish(broken, { listingId: 'abc' })).not.toThrow();
  });

  it('phone wizard: success path uses the helper, does not wait on the alert, locks repeat publishes', () => {
    const src = read('screens/host/CreateEditListingScreen.tsx');
    expect(src).not.toMatch(/parentNav\.navigate\('Listings'\)/);
    expect(src).toMatch(/leaveListingWizardAfterPublish\(navigation, \{ listingId: createdListingId \}\)/);
    expect(src).toMatch(/if \(saveLockRef\.current \|\| publishedRef\.current\) return;/);
    expect(src).toMatch(/disabled=\{saving \|\| published\}/);
    // success alert is no longer awaited before leaving Review
    expect(src).not.toMatch(/await showAlert\(\{ title: 'Listing Posted!'/);
    // a failure after the insert still leaves Review instead of saying "Failed to save listing"
    expect(src).toMatch(/if \(publishedRef\.current\) \{\s*\/\/ Saved already/);
  });

  it('web wizard: uses the helper, guards double taps, post-publish failures are not publish errors', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).toMatch(/leaveListingWizardAfterPublish\(navigation, \{ listingId: id \}\)/);
    expect(src).toMatch(/if \(publishLockRef\.current \|\| publishedRef\.current\) return;/);
    expect(src).toMatch(/disabled=\{publishing(?:\s*\|\|\s*savingDraft)?\}/);
    expect(src).toMatch(/if \(publishedRef\.current\) \{\s*console\.warn\('\[CreateListing\] post-publish step failed/);
    expect(src).toMatch(/if \(!isEdit\) \{\s*clearLocalDraft\(\);/);
  });
});
