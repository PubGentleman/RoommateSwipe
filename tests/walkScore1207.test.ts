import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  decideCache, parseWalkScoreResponse, statusMessage, walkScoreAddressString, walkScoreCacheKey,
} from '../supabase/functions/listing-walkscore/logic';
import { updateTouchesLocation } from '../services/listingWalkScore';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const greenpoint = {
  address: '77 Commercial Street', city: 'Brooklyn', state: 'NY', zip_code: '11222',
  coordinates: { lat: 40.737956, lng: -73.956932 },
};

describe('listing-walkscore cache (draft 131)', () => {
  it('cache key ignores case, punctuation and spacing, and rounds coordinates to ~1 m', () => {
    const a = walkScoreCacheKey(greenpoint);
    const b = walkScoreCacheKey({ ...greenpoint, address: ' 77  commercial street. ', coordinates: { lat: 40.7379561, lng: -73.9569321 } });
    expect(a).toBe(b);
  });

  it('reuses saved scores while the address is unchanged (no Walk Score call)', () => {
    const meta = { cacheKey: walkScoreCacheKey(greenpoint) };
    expect(decideCache(greenpoint, { walk_score: 90, transit_score: 97 }, meta)).toBe('cached');
  });

  it('fetches again when the address or coordinates changed', () => {
    const meta = { cacheKey: walkScoreCacheKey(greenpoint) };
    expect(decideCache({ ...greenpoint, address: '100 Commercial Street' }, { walk_score: 90 }, meta)).toBe('fetch');
    expect(decideCache({ ...greenpoint, coordinates: { lat: 40.75, lng: -73.95 } }, { walk_score: 90 }, meta)).toBe('fetch');
    expect(decideCache(greenpoint, { walk_score: 90 }, null)).toBe('fetch');
  });

  it('does not retry a recent no-score attempt for the same address, retries after the cooldown', () => {
    const now = Date.parse('2026-12-08T04:00:00Z');
    const recent = { cacheKey: walkScoreCacheKey(greenpoint), attemptedAt: '2026-12-08T03:00:00Z', status: 2 };
    const old = { cacheKey: walkScoreCacheKey(greenpoint), attemptedAt: '2026-12-07T10:00:00Z', status: 2 };
    expect(decideCache(greenpoint, { walk_score: null, transit_score: null }, recent, now)).toBe('cooldown');
    expect(decideCache(greenpoint, { walk_score: null, transit_score: null }, old, now)).toBe('fetch');
  });

  it('builds the address string sent to Walk Score', () => {
    expect(walkScoreAddressString(greenpoint)).toBe('77 Commercial Street, Brooklyn, NY, 11222');
  });
});

describe('listing-walkscore response parsing', () => {
  const sample = {
    status: 1, walkscore: 90, description: 'Very Walkable',
    logo_url: 'https://cdn.walk.sc/images/api-logo.png',
    help_link: 'https://www.redfin.com/how-walk-score-works',
    ws_link: 'https://www.walkscore.com/score/77-Commercial-Street-Brooklyn-NY-11222/lat=40.737956/lng=-73.956932/',
    transit: { score: 97, description: "Rider's Paradise" },
    bike: { score: 70, description: 'Very Bikeable' },
  };
  it('reads scores, labels and attribution links', () => {
    const p = parseWalkScoreResponse(sample);
    expect(p).toMatchObject({ status: 1, walk: 90, walkLabel: 'Very Walkable', transit: 97, transitLabel: "Rider's Paradise" });
    expect(p.wsLink).toContain('walkscore.com/score/77-Commercial-Street');
    expect(p.logoUrl).toBe('https://cdn.walk.sc/images/api-logo.png');
  });
  it('ignores scores when status is not 1 and maps status codes', () => {
    const p = parseWalkScoreResponse({ status: 40, walkscore: 50 });
    expect(p.walk).toBeNull();
    expect(statusMessage(40)).toBe('walkscore_key_invalid');
    expect(statusMessage(41)).toBe('walkscore_daily_quota_exceeded');
  });
  it('drops non-https links', () => {
    expect(parseWalkScoreResponse({ ...sample, ws_link: 'javascript:alert(1)' }).wsLink).toBeNull();
  });
});

describe('listing-walkscore edge function is non-AI and key-safe', () => {
  const src = read('supabase/functions/listing-walkscore/index.ts');
  it('never calls an AI provider', () => {
    expect(src).not.toMatch(/anthropic|openai|x\.ai|api\.x\.ai|gemini|generativelanguage/i);
    expect(read('supabase/functions/listing-walkscore/logic.ts')).not.toMatch(/anthropic|openai|x\.ai|gemini/i);
  });
  it('reads WALKSCORE_API_KEY and reports key_not_set without exposing it', () => {
    expect(src).toContain("Deno.env.get('WALKSCORE_API_KEY')");
    expect(src).toContain("result: 'key_not_set'");
    expect(src).not.toMatch(/key:\s*key\b/);
  });
  it('only the listing host, the service role or the one-time backfill token can trigger a fetch', () => {
    expect(src).toContain('listing.host_id !== userId && listing.host_profile_id !== userId');
    expect(src).toContain("walkscore_backfill_token_valid");
  });
});

describe('client hooks', () => {
  it('detects location edits', () => {
    expect(updateTouchesLocation({ title: 'x' })).toBe(false);
    expect(updateTouchesLocation({ address: '1 Main' })).toBe(true);
    expect(updateTouchesLocation({ coordinates: { lat: 1, lng: 2 } })).toBe(true);
  });
  it('createListing and updateListing ask for the score (fire-and-forget)', () => {
    const s = read('services/listingService.ts');
    expect(s).toContain('requestListingWalkScore(data?.id);');
    expect(s).toContain('if (updateTouchesLocation(sanitizedUpdates as Record<string, unknown>)) requestListingWalkScore(id);');
  });
});

describe('web display with Walk Score attribution', () => {
  it('cards and the listing page render the attributed row', () => {
    for (const f of ['screens/web/WebExploreScreen.tsx', 'screens/web/WebSavedListingsScreen.tsx', 'screens/web/WebListingDetailScreen.tsx', 'screens/web/WebGroupApartmentSuggestionsScreen.tsx', 'screens/web/host/_listingCard.tsx']) {
      expect(read(f), f).toContain('<WebWalkScoreRow');
    }
  });
  it('row shows the API logo linked to How Walk Score Works and links scores to the address page; hidden when empty', () => {
    const c = read('components/web/WebWalkScoreRow.tsx');
    expect(c).toContain('WALKSCORE_LOGO_URL');
    expect(c).toContain('linkProps(help)');
    expect(c).toContain('linkProps(page)');
    expect(c).toContain('if (!hasWalk && !hasTransit) return null;');
  });
});
