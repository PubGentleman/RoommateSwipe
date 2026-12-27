/**
 * Property card fact chips (Dec 27 2026): lease term / sublet, utilities included and furnished, alongside
 * "Host lives here", Pet Friendly, No Fee and Laundry. Concise labels, capped so the card never bloats vertically.
 */
import { normalizeLeaseTerm } from './leaseTerm';

export interface CardFactsInput {
  hostLivesIn?: boolean | null;
  leaseTerm?: string | null;
  leaseTermsOffered?: string[] | null;
  /** 'lease' | 'sublet' (native propertyType) */
  propertyType?: string | null;
  /** Raw amenity ids or labels (native) and/or display labels (web). */
  amenities?: unknown[] | null;
  amenityIds?: unknown[] | null;
}

export function leaseTermChipLabel(raw: unknown): string | null {
  const v = normalizeLeaseTerm(raw);
  if (v === 'month_to_month') return 'Month-to-month';
  if (v === '6_months') return '6-mo lease';
  if (v === '12_months') return '12-mo lease';
  if (v === '24_months') return '24-mo lease';
  return null;
}

const norm = (a: unknown) => String(a ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

function amenityTokens(input: CardFactsInput): string[] {
  return [...(input.amenityIds || []), ...(input.amenities || [])].map(norm).filter(Boolean);
}

const AMENITY_LABELS: Record<string, string> = {
  pet_friendly: 'Pet Friendly',
  no_fee: 'No Fee',
  furnished: 'Furnished',
  laundry: 'Laundry',
  in_unit_laundry: 'Laundry',
  in_building_laundry: 'Laundry',
  gym: 'Gym',
  parking: 'Parking',
  dishwasher: 'Dishwasher',
  doorman: 'Doorman',
  elevator: 'Elevator',
  balcony: 'Balcony',
  outdoor_space: 'Outdoor Space',
  rooftop: 'Rooftop',
  backyard: 'Backyard',
  air_conditioning: 'A/C',
  central_air: 'A/C',
};

export function listingCardFactChips(input: CardFactsInput, max = 6): string[] {
  const out: string[] = [];
  const push = (label: string) => {
    if (!label || out.length >= max) return;
    if (!out.some((x) => x.toLowerCase() === label.toLowerCase())) out.push(label);
  };
  const tokens = amenityTokens(input);
  if (input.hostLivesIn) push('Host lives here');
  if (String(input.propertyType ?? '').toLowerCase() === 'sublet') push('Sublet');
  const offered = Array.isArray(input.leaseTermsOffered) ? input.leaseTermsOffered : [];
  const lease = leaseTermChipLabel(input.leaseTerm) ?? (offered.length === 1 ? leaseTermChipLabel(offered[0]) : null);
  if (lease) push(lease);
  if (tokens.some((t) => t === 'utilities_included' || t === 'utilities_incl.' || t.includes('utilities_included'))) push('Utilities incl.');
  if (tokens.includes('furnished')) push('Furnished');
  // Remaining amenities, in the order the card used before (Pet Friendly, No Fee, Laundry, ...).
  const order = ['pet_friendly', 'no_fee', 'laundry', 'in_unit_laundry', 'in_building_laundry', 'gym', 'parking'];
  for (const key of order) if (tokens.includes(key)) push(AMENITY_LABELS[key]);
  for (const t of tokens) {
    if (t === 'utilities_included' || t === 'furnished') continue;
    if (AMENITY_LABELS[t]) push(AMENITY_LABELS[t]);
  }
  return out;
}
