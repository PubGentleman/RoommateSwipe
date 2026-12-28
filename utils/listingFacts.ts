/** Shared listing facts for the A1 card and Apartment Detail (Design Batch 1). */
import { getUpfrontCostParts } from './apartmentCardMeta';
import { normalizeLeaseTerm } from './leaseTerm';
import { boroughOf } from './areaSpotlight';
import { effectivePetPolicy } from './wholeApartment';

export interface ListingFactsInput {
  rent?: number | null;
  amenities?: unknown[] | null;
  description?: string | null;
  petPolicy?: string | null;
  petsAllowed?: boolean | null;
  depositMode?: string | null;
  securityDeposit?: number | null;
  noFee?: boolean | null;
  brokerFee?: number | null;
  leaseTerm?: string | null;
  concessionMonths?: number | null;
}

const tokens = (a?: unknown[] | null) => new Set((Array.isArray(a) ? a : []).filter((x): x is string => typeof x === 'string').map((x) => x.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')));

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, half: 0.5 };

/** Free months offered on the lease, only when the listing states it. */
export function concessionMonths(i: ListingFactsInput): number | null {
  if (typeof i.concessionMonths === 'number' && i.concessionMonths > 0 && i.concessionMonths <= 6) return i.concessionMonths;
  const hay = [i.description || '', ...(Array.isArray(i.amenities) ? i.amenities.filter((x) => typeof x === 'string').map((x) => String(x).replace(/_/g, ' ')) : [])].join(' \n ');
  const m = hay.match(/\b(\d(?:\.5)?|one|two|three|half)(?:\s+a)?[\s-]+months?(?:['’]s)?(?:\s+of)?(?:\s+rent)?[\s-]+free\b/i) || hay.match(/\bfree\s+rent\s+for\s+(\d(?:\.5)?|one|two|three)\s+months?\b/i);
  if (!m) return null;
  const n = WORD_NUM[m[1].toLowerCase()] ?? Number(m[1]);
  return n > 0 && n <= 6 ? n : null;
}

export function concessionLabel(n: number): string {
  return n + (n === 1 ? ' month free' : ' months free');
}

export function hasNoFee(i: ListingFactsInput): boolean {
  return getUpfrontCostParts({ amenities: i.amenities as any, noFee: i.noFee, brokerFee: i.brokerFee }).noFee;
}

/** Right-aligned promo on the A1 card. */
export function cardConcession(i: ListingFactsInput): string | null {
  const c = concessionMonths(i);
  if (c) return concessionLabel(c);
  return hasNoFee(i) ? 'No Fee' : null;
}

export function leaseMonths(term?: string | null): number | null {
  const t = normalizeLeaseTerm(term);
  return t === '6_months' ? 6 : t === '12_months' ? 12 : t === '24_months' ? 24 : null;
}

export function money(n: number, cents = false): string {
  const v = cents ? Math.round(n * 100) / 100 : Math.round(n);
  return '$' + v.toLocaleString('en-US', cents && v % 1 !== 0 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
}

export interface NetEffective { concession: string; net: number; netLabel: string; formula: string }

export function netEffective(i: ListingFactsInput): NetEffective | null {
  const rent = Number(i.rent);
  const free = concessionMonths(i);
  const months = leaseMonths(i.leaseTerm);
  if (!(rent > 0) || !free || !months || free >= months) return null;
  const paid = months - free;
  const total = rent * paid;
  const net = Math.round((total / months) * 100) / 100;
  const netLabel = money(net, true) + '/mo';
  return {
    concession: concessionLabel(free) + ' on a ' + months + '-month lease',
    net,
    netLabel,
    formula: money(rent) + ' × ' + paid + ' months paid = ' + money(total, true) + ' ÷ ' + months + ' months = ' + netLabel + ' net effective.',
  };
}

const PETS: Record<string, string> = {
  no_pets: 'No pets', pets_ok: 'Pets OK', cats_only: 'Cats OK', dogs_only: 'Dogs OK', cats_and_dogs: 'Cats & dogs OK', all_pets: 'Pets OK',
};

export interface LeaseDetailItem { key: 'pets' | 'utilities' | 'movein'; label: string; value: string }

export function leaseDetailItems(i: ListingFactsInput): LeaseDetailItem[] {
  const t = tokens(i.amenities);
  const pet = PETS[effectivePetPolicy(i.petPolicy, i.amenities as any) || ''] ?? (i.petsAllowed === true || t.has('pet_friendly') || t.has('pets_allowed') ? 'Pets OK' : i.petsAllowed === false ? 'No pets' : 'Ask the host');
  const utils: string[] = [];
  if (t.has('utilities_included') || t.has('all_utilities_included')) utils.push('Included');
  else {
    if (t.has('heat_included')) utils.push('Heat');
    if (t.has('hot_water_included')) utils.push(utils.length ? 'hot water' : 'Hot water');
    if (t.has('wifi') || t.has('wifi_included')) utils.push('WiFi');
  }
  const utilities = utils.length ? (utils.length > 1 ? utils.slice(0, -1).join(', ') + ' & ' + utils[utils.length - 1] : utils[0]) : 'Ask the host';
  const rent = Number(i.rent) || 0;
  const dep = Number(i.securityDeposit) || 0;
  const mode = String(i.depositMode || '');
  let movein = '1st month';
  if (mode === 'none') movein += ' · No security deposit';
  else if (dep > 0) movein += rent > 0 && Math.abs(dep - rent) <= 1 ? ' + 1 mo. security' : ' + ' + money(dep) + ' security';
  else if (mode === 'required') movein += ' + security deposit';
  else movein += ' · Ask host about deposit';
  if (hasNoFee(i)) movein += ' · No broker fee';
  return [
    { key: 'pets', label: 'Pet Policy', value: pet },
    { key: 'utilities', label: 'Utilities included', value: utilities },
    { key: 'movein', label: 'Move-in Costs', value: movein },
  ];
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
}

export function priceHistoryLines(rows: Array<{ rent: number; changedAt: string }>, current: { rent?: number | null; createdAt?: string | null }): Array<{ label: string; value: string }> {
  const sorted = [...rows].sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt));
  if (!sorted.length) {
    const d = shortDate(current.createdAt);
    return d && Number(current.rent) > 0 ? [{ label: 'Listed · ' + d, value: money(Number(current.rent)) + '/mo' }] : [];
  }
  return sorted.map((r, idx) => ({
    label: (idx === 0 ? 'Listed' : idx === sorted.length - 1 ? 'First listed' : 'Price change') + ' · ' + (shortDate(r.changedAt) || ''),
    value: money(r.rent) + '/mo',
  }));
}

/** Street name without the house number. */
export function streetName(address?: string | null): string | null {
  const first = String(address || '').split(',')[0].trim();
  const s = first.replace(/^\d+[\w-]*\s+/, '').replace(/\s+(apt|unit|#).*$/i, '').trim();
  if (!s || /^\d+$/.test(s) || s.length > 40) return null;
  return s;
}

export function cardAddressLine(address?: string | null, neighborhood?: string | null, city?: string | null): string {
  const street = streetName(address);
  const hood = (neighborhood || '').trim();
  const b = boroughOf(hood, city);
  const area = [hood, b && b !== hood ? b : null].filter(Boolean).join(', ');
  return [street && street.toLowerCase() !== hood.toLowerCase() ? street : null, area].filter(Boolean).join(' · ');
}
