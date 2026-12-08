/**
 * Group commute-area fit (Dec 7 2026, fix-everything item 7). Pure, no network, no AI.
 * Inputs are station indices only (renter_commute_prefs.area_stations: stations from which that member stays within their own
 * commute limit). Work locations and minutes never enter or leave this module.
 * Spec (transit-1207.md): commute only counts when 2+ members set one; a listing within an ~8 minute walk (0.4 mi at
 * 25 min/mile) of a station inside someone's area "works" for them; unanswered members and listings without an exact point
 * neither help nor hurt (renormalized away).
 */
import { SUBWAY_NODES } from '../constants/subwayGraph';

export const GROUP_COMMUTE_WALK_MILES = 0.4;
export const GROUP_COMMUTE_MIN_MEMBERS = 2;
/** Points out of 100 for commute in the group -> listing score when it applies (same 25 as apartment fit). */
export const GROUP_COMMUTE_WEIGHT = 0.25;

function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Exact listing point from listings.coordinates ({lat,lng} or {latitude,longitude}); null when missing (no neighborhood guess). */
export function exactListingPoint(coordinates: any): { lat: number; lng: number } | null {
  const lat = Number(coordinates?.lat ?? coordinates?.latitude);
  const lng = Number(coordinates?.lng ?? coordinates?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0 ? { lat, lng } : null;
}

/** Station indices within the walk limit of a point, nearest first (max 6, like the web badge). */
export function stationsNear(p: { lat: number; lng: number }, maxMiles = GROUP_COMMUTE_WALK_MILES, limit = 6): number[] {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < SUBWAY_NODES.length; i++) {
    const m = haversineMiles(p, { lat: SUBWAY_NODES[i][1], lng: SUBWAY_NODES[i][2] });
    if (m <= maxMiles) out.push([i, m]);
  }
  return out.sort((a, b) => a[1] - b[1]).slice(0, limit).map((x) => x[0]);
}

export interface GroupCommuteListingFit {
  /** True when 2+ members have a commute area and the listing has an exact point. */
  active: boolean;
  membersWithCommute: number;
  /** Members (with a commute) for whom the listing is inside their area. */
  membersServed: number;
  worksForEveryone: boolean;
  /** 0-100, null when not active. */
  score: number | null;
}

export function groupCommuteListingFit(memberAreas: Array<number[] | null | undefined>, listingCoordinates: any): GroupCommuteListingFit {
  const areas = memberAreas.filter((a): a is number[] => Array.isArray(a) && a.length > 0);
  const base = { membersWithCommute: areas.length, membersServed: 0, worksForEveryone: false };
  const pt = exactListingPoint(listingCoordinates);
  if (areas.length < GROUP_COMMUTE_MIN_MEMBERS || !pt) return { ...base, active: false, score: null };
  const near = stationsNear(pt);
  const served = areas.filter((a) => { const s = new Set(a); return near.some((x) => s.has(x)); }).length;
  return { active: true, membersWithCommute: areas.length, membersServed: served, worksForEveryone: served === areas.length, score: Math.round((served / areas.length) * 100) };
}

/** Group -> listing score: v22 was transit 45% + budget 55%; with commute it is transit 30% + budget 45% + commute 25%. */
export function blendGroupListingScore(transitScore: number, budgetScore: number, fit: Pick<GroupCommuteListingFit, 'active' | 'score'>): number {
  if (!fit.active || fit.score == null) return Math.round(transitScore * 0.45 + budgetScore * 0.55);
  return Math.round(transitScore * 0.30 + budgetScore * 0.45 + fit.score * GROUP_COMMUTE_WEIGHT);
}

/**
 * Group compatibility number with the group's shared commute area (group_commute_overlap: counts + shared station indices).
 * Same similarity curve as the roommate commuteArea category (shared / smaller area, full at 50% and 8+ stations, no overlap
 * 0.05) and the same 10-of-100 weight; fewer than 2 members with a commute -> the pair average unchanged.
 */
export function groupScoreWithCommute(
  averagePairwiseScore: number,
  commute?: { membersWithCommute: number; sharedCount: number; minAreaCount?: number | null } | null,
): { score: number; commuteSimilarity: number | null; warning?: string } {
  if (!commute || commute.membersWithCommute < GROUP_COMMUTE_MIN_MEMBERS) return { score: Math.round(averagePairwiseScore), commuteSimilarity: null };
  const shared = Math.max(0, commute.sharedCount);
  let s: number;
  if (shared === 0) s = 0.05;
  else {
    const minArea = commute.minAreaCount && commute.minAreaCount > 0 ? commute.minAreaCount : shared;
    s = Math.max(0.1, Math.min(1, (shared / minArea) / 0.5) * Math.min(1, shared / 8));
  }
  const score = Math.round(averagePairwiseScore * 0.9 + s * 100 * 0.1);
  return shared === 0
    ? { score, commuteSimilarity: s, warning: 'It may be hard to find a place that works for everyone\u2019s commute.' }
    : { score, commuteSimilarity: s };
}
