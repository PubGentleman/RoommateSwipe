import { NEIGHBORHOODS } from './locationData';
import { stationLatLng, haversineMiles, inSubwayArea, stationCount } from './subwayCommute';

const CORE = new Set(['Midtown', 'Financial District']);
const SHORT: Record<string, string> = { 'Long Island City': 'LIC' };

const NYC = Object.values(NEIGHBORHOODS).filter((n) => n.state === 'NY' && inSubwayArea(n.coordinates));
let stationToHood: Array<string | null> | null = null;

function build() {
  stationToHood = [];
  for (let i = 0; i < stationCount(); i++) {
    const p = stationLatLng(i);
    let best: string | null = null, bd = 1.6;
    for (const n of NYC) {
      const d = haversineMiles(p, n.coordinates);
      if (d < bd) { bd = d; best = n.name; }
    }
    stationToHood.push(best);
  }
}

/** Neighborhood names for a set of station indices, most stations first. Residential areas are preferred over Midtown / Financial District. Names only. */
export function neighborhoodsForStations(stations: number[], max = 2): string[] {
  if (!stationToHood) build();
  const count = new Map<string, number>();
  for (const s of stations) { const h = stationToHood![s]; if (h) count.set(h, (count.get(h) || 0) + 1); }
  // Rank by how completely the neighborhood is covered (share of its own stations that work for both), then by size:
  // a whole neighborhood that works for both beats a big one that only half works.
  const total = new Map<string, number>();
  for (const h of stationToHood!) if (h) total.set(h, (total.get(h) || 0) + 1);
  // Coverage in quarters (so 90% and 100% tie), then outer-borough neighborhoods before Manhattan (where people look for an apartment), then size.
  const cover = (n: string) => Math.floor(((count.get(n) || 0) / (total.get(n) || 1)) * 4 + 1e-9);
  const manhattan = (n: string) => (NEIGHBORHOODS[n]?.borough === 'Manhattan' ? 1 : 0);
  const ranked = [...count.keys()]
    .sort((a, b) => cover(b) - cover(a) || manhattan(a) - manhattan(b) || (count.get(b) || 0) - (count.get(a) || 0) || a.localeCompare(b));
  const residential = ranked.filter((n) => !CORE.has(n));
  return (residential.length ? residential : ranked).slice(0, max).map((n) => SHORT[n] || n);
}
