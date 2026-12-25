/** Instant non-AI listing breakdown from the listing row (logistics only). CTO-61. */
import { piSafeText, usd } from '../services/piDailyFeedModel';
import type { PiLogisticsRow } from '../services/piLiveAiService';

const roomTypeLabel = (l: any) => {
  const rt = String(l?.room_type ?? l?.roomTypeRaw ?? l?.roomType ?? '').toLowerCase();
  if (/entire|whole/.test(rt)) return 'Entire apartment';
  if (/shared/.test(rt)) return 'Shared room';
  if (/private|room/.test(rt)) return 'Private room';
  return 'Not listed';
};

/** Instant non-AI breakdown from the listing row (logistics only). */
export function localListingBreakdown(listing: any): { rows: PiLogisticsRow[]; hostQuestions: string[]; summary: string } {
  const l = listing ?? {};
  const rent = Number(l.rent ?? l.price);
  const rows: PiLogisticsRow[] = [
    { label: 'Rent', value: Number.isFinite(rent) && rent > 0 ? `${usd(rent)}/mo` : 'Not listed' },
    { label: 'Room type', value: roomTypeLabel(l) },
    { label: 'Neighborhood & transit', value: [piSafeText(l.neighborhood), l.transit_score != null ? `Transit Score ${l.transit_score}` : null].filter(Boolean).join(' · ') || 'Not listed' },
    { label: 'Move-in & lease', value: [l.available_date || l.availableDate ? (() => { const raw = String(l.available_date ?? l.availableDate).slice(0, 10); const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/); const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return `Available ${m ? `${M[+m[2]-1]} ${+m[3]}, ${m[1]}` : raw}`; })() : 'Available now', piSafeText(l.lease_term ?? l.leaseTerm) ? `Lease: ${l.lease_term ?? l.leaseTerm}` : null].filter(Boolean).join(' · ') },
    { label: 'House rules', value: [piSafeText(l.pet_policy ?? l.petPolicy) ? `Pets: ${l.pet_policy ?? l.petPolicy}` : null].filter(Boolean).join(' · ') || 'Ask the host about house rules' },
  ];
  return {
    rows,
    hostQuestions: ['What is included in the rent (utilities, wifi)?', 'What does move-in cost in total, including deposit?'],
    summary: 'Instant breakdown from the listing details.',
  };
}

