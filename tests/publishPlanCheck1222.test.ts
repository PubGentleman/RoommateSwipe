// publish-plan-check: "Unable to verify plan" on Publish Listing (Step 8) no longer blocks free hosts.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { supabase } from '../lib/supabase';
import { countActiveListings, countActiveListingsWithRetry } from '../services/listingService';
import { getDefaultHostSubscription } from '../utils/hostPricing';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

/** Makes supabase.from('listings') resolve to the given results in order. */
function queueResults(results: Array<{ count: number | null; error: any }>) {
  let i = 0;
  vi.spyOn(supabase, 'from').mockImplementation(() => {
    const r = results[Math.min(i++, results.length - 1)];
    const q: any = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') return (res: any) => res({ data: null, count: r.count, error: r.error });
        return () => q;
      },
    });
    return q;
  });
}

describe('countActiveListingsWithRetry', () => {
  beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it('returns the count on the first try', async () => {
    queueResults([{ count: 1, error: null }]);
    expect(await countActiveListingsWithRetry('h1', 3, 1)).toBe(1);
  });

  it('returns 0 (not null) when the host has no live listings', async () => {
    queueResults([{ count: 0, error: null }]);
    expect(await countActiveListings('h1')).toBe(0);
  });

  it('retries after a transient failure and succeeds', async () => {
    queueResults([{ count: null, error: { message: 'network' } }, { count: 2, error: null }]);
    expect(await countActiveListingsWithRetry('h1', 3, 1)).toBe(2);
  });

  it('returns null only when every attempt fails, and logs the error', async () => {
    queueResults([{ count: null, error: { code: '500', message: 'boom' } }]);
    expect(await countActiveListingsWithRetry('h1', 3, 1)).toBeNull();
    expect(console.warn).toHaveBeenCalled();
  });

  it('no host id: null without querying', async () => {
    expect(await countActiveListingsWithRetry('', 3, 1)).toBeNull();
  });
});

describe('free host plan', () => {
  it('default host subscription is a free plan object, not null', () => {
    const d = getDefaultHostSubscription();
    expect(d).toBeTruthy();
    expect(d.plan).toBe('free');
  });
});

describe('publish checks', () => {
  it('phone publish no longer blocks when hostSub has not loaded, and retries the count', () => {
    const s = read('screens/host/CreateEditListingScreen.tsx');
    expect(s).not.toMatch(/if \(!hostSub \|\| liveCount === null\)/);
    expect(s).not.toMatch(/if \(!hostSub \|\| serverActiveCount === null\)/);
    expect(s).toMatch(/countActiveListingsWithRetry\(user\.id\)/);
    expect(s).toMatch(/canAddListing\(liveCount\)/);
  });
  it('review step still enforces the cap when the count is known', () => {
    const s = read('screens/host/CreateEditListingScreen.tsx');
    expect(s).toMatch(/if \(serverActiveCount !== null\) \{\s*const capResult = canAddListing\(serverActiveCount\)/);
  });
  it('activate listing and web publish retry the count too', () => {
    expect(read('screens/host/HostListingDetailScreen.tsx')).toMatch(/countActiveListingsWithRetry\(user\.id\)/);
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/countActiveListingsWithRetry\(user\.id\)/);
  });
});
