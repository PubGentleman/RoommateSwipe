/**
 * "Rooms for rent" (phase 2, Dec 15 2026; Errol approved). Pure helpers shared by the app (web + phone) and Edge Functions.
 * No imports, no network: safe for Deno and Node/Vitest.
 *
 * Data (draft 195, PROPOSED, not applied): listing_rooms rows hold each open room's own rent / date / status.
 * A listing with NO rows behaves exactly as before (rooms_available + listings.rent).
 * Flag: ROOMS_FOR_RENT_ENABLED (Edge env) / EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED (app). Default false.
 */

export type RoomStatus = 'open' | 'rented';

export interface ListingRoom {
  id: string;
  listing_id: string;
  position: number;
  label: string | null;
  rent: number;
  size_sqft: number | null;
  notes: string | null;
  private_bath: boolean;
  /** YYYY-MM-DD */
  available_date: string | null;
  photo_urls: string[];
  status: RoomStatus;
  rented_at?: string | null;
}

export const ROOM_RENT_MIN = 200;
export const ROOM_RENT_MAX = 50000;
export const ROOM_LABEL_MAX = 60;
export const ROOM_NOTES_MAX = 300;
export const ROOM_PHOTOS_MAX = 10;

/** Edge Functions: env ROOMS_FOR_RENT_ENABLED=true turns per-room matching on. Anything else = off. */
export function roomsForRentEnabledFromEnv(): boolean {
  try {
    // deno-lint-ignore no-explicit-any
    const D = (globalThis as any).Deno;
    const v = D?.env?.get?.('ROOMS_FOR_RENT_ENABLED');
    return typeof v === 'string' && v.trim().toLowerCase() === 'true';
  } catch {
    return false;
  }
}

const toInt = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
};
const toDate = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** Normalize a DB row (or anything row-shaped) into a ListingRoom. Returns null when it has no id / listing / rent. */
export function normalizeRoom(r: any): ListingRoom | null {
  if (!r || !r.id || !r.listing_id) return null;
  const rent = toInt(r.rent);
  if (!rent || rent <= 0) return null;
  return {
    id: String(r.id),
    listing_id: String(r.listing_id),
    position: toInt(r.position) ?? 1,
    label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : null,
    rent,
    size_sqft: toInt(r.size_sqft),
    notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim() : null,
    private_bath: !!r.private_bath,
    available_date: toDate(r.available_date),
    photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls.filter((x: unknown) => typeof x === 'string' && x) : [],
    status: r.status === 'rented' ? 'rented' : 'open',
    rented_at: r.rented_at ?? null,
  };
}

export function sortRooms(rooms: ListingRoom[]): ListingRoom[] {
  return [...rooms].sort((a, b) => a.position - b.position);
}

export function openRooms(rooms: ListingRoom[] | null | undefined): ListingRoom[] {
  return sortRooms((rooms ?? []).filter((r) => r.status === 'open'));
}

/** "Room 2" or the host's label: "Back bedroom". */
export function roomName(r: Pick<ListingRoom, 'label' | 'position'>): string {
  return r.label && r.label.trim() ? r.label.trim() : 'Room ' + r.position;
}

/**
 * Effective open-room count: room rows win when there are any (marking one rented lowers it); otherwise the generated
 * listings.rooms_available. Never above rooms_available when that is known.
 */
export function effectiveOpenRooms(
  listing: { rooms_available?: number | null; open_rooms_count?: number | null },
  rooms?: ListingRoom[] | null,
): number | null {
  const avail = toInt(listing.rooms_available);
  let open: number | null = null;
  if (rooms && rooms.length) open = openRooms(rooms).length;
  else if (listing.open_rooms_count != null) open = toInt(listing.open_rooms_count);
  if (open == null) return avail;
  return avail != null ? Math.max(0, Math.min(open, avail)) : open;
}

/** Cheapest open room rent, or null (no rows / none open). */
export function roomsFromRent(rooms: ListingRoom[] | null | undefined): number | null {
  const o = openRooms(rooms);
  return o.length ? Math.min(...o.map((r) => r.rent)) : null;
}

/** Earliest available date among open rooms (YYYY-MM-DD), or null. */
export function roomsNextAvailable(rooms: ListingRoom[] | null | undefined): string | null {
  const ds = openRooms(rooms).map((r) => r.available_date).filter((d): d is string => !!d).sort();
  return ds[0] ?? null;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** 0..1 budget closeness, same steps as apartmentFit (in budget = 1, 5% over = 0.7, 10% = 0.45, 20% = 0.2, else 0). */
export function roomBudgetScore(rent: number, budgetMax: number | null | undefined): number | null {
  if (!budgetMax || budgetMax <= 0) return null;
  const over = (rent - budgetMax) / budgetMax;
  if (over <= 0) return 1;
  return over <= 0.05 ? 0.7 : over <= 0.1 ? 0.45 : over <= 0.2 ? 0.2 : 0;
}

/** 0..1 move-in closeness, same steps as apartmentFit (ready by move-in = 1; 2 wk late 0.7; 30 d 0.4; 60 d 0.15). */
export function roomMoveInScore(availableDate: string | null | undefined, moveInDate: string | null | undefined): number | null {
  const a = toDate(availableDate), m = toDate(moveInDate);
  if (!a || !m) return null;
  const late = daysBetween(m, a);
  if (late <= 0) return 1;
  return late <= 14 ? 0.7 : late <= 30 ? 0.4 : late <= 60 ? 0.15 : 0;
}

export interface BestRoomPick {
  room: ListingRoom;
  budgetScore: number | null;
  moveInScore: number | null;
}

/**
 * The best-fitting OPEN room for one renter: highest budget score (weight 30) + move-in score (weight 15), the same
 * weights apartmentFit uses; ties go to the cheaper room, then the earlier date, then position. Null when no open rooms.
 * A room's own available_date is used, falling back to the listing date.
 */
export function bestRoomFor(
  rooms: ListingRoom[] | null | undefined,
  needs: { budgetMax?: number | null; moveInDate?: string | null },
  listingAvailableDate?: string | null,
): BestRoomPick | null {
  const o = openRooms(rooms);
  if (!o.length) return null;
  let best: BestRoomPick | null = null;
  let bestPts = -1;
  for (const room of o) {
    const b = roomBudgetScore(room.rent, needs.budgetMax);
    const m = roomMoveInScore(room.available_date ?? listingAvailableDate ?? null, needs.moveInDate);
    const pts = (b ?? 0) * 30 + (m ?? 0) * 15;
    const better = !best || pts > bestPts + 1e-9 || (Math.abs(pts - bestPts) < 1e-9 && (
      room.rent < best.room.rent || (room.rent === best.room.rent && (
        (room.available_date ?? '9999') < (best.room.available_date ?? '9999') ||
        ((room.available_date ?? '9999') === (best.room.available_date ?? '9999') && room.position < best.room.position)))));
    if (better) { best = { room, budgetScore: b, moveInScore: m }; bestPts = pts; }
  }
  return best;
}

export interface GroupRoomsPick {
  rooms: ListingRoom[];
  /** Sum of the picked rooms' rents (what the group pays in total). */
  totalRent: number;
  /** Highest picked room rent: the most any one member would pay. */
  maxShare: number;
  /** The LATEST available date among the picked rooms (the group moves in together). */
  availableDate: string | null;
}

/**
 * A group of N renting rooms in one listing: the N cheapest open rooms (earlier date breaks ties). Null when fewer than N
 * rooms are open.
 */
export function cheapestRoomsForGroup(
  rooms: ListingRoom[] | null | undefined,
  groupSize: number,
  listingAvailableDate?: string | null,
): GroupRoomsPick | null {
  const n = Math.max(1, Math.round(groupSize || 1));
  const o = openRooms(rooms).sort((a, b) => a.rent - b.rent || (a.available_date ?? '9999').localeCompare(b.available_date ?? '9999') || a.position - b.position);
  if (o.length < n) return null;
  const picked = o.slice(0, n);
  const dates = picked.map((r) => r.available_date ?? listingAvailableDate ?? null).filter((d): d is string => !!d).sort();
  return {
    rooms: picked,
    totalRent: picked.reduce((s, r) => s + r.rent, 0),
    maxShare: Math.max(...picked.map((r) => r.rent)),
    availableDate: dates.length ? dates[dates.length - 1] : null,
  };
}

/** Budget band for host-side candidate search (pi-host-matchmaker): renters whose budget fits ANY open room. */
export function roomsBudgetBand(rooms: ListingRoom[] | null | undefined): { min: number; max: number } | null {
  const o = openRooms(rooms);
  if (!o.length) return null;
  return { min: Math.min(...o.map((r) => r.rent)), max: Math.max(...o.map((r) => r.rent)) };
}

/** Does any open room fall inside a renter's budget range? (Explore budget filter.) */
export function anyRoomInBudget(rooms: ListingRoom[] | null | undefined, min?: number | null, max?: number | null): boolean {
  return openRooms(rooms).some((r) => (min == null || r.rent >= min) && (max == null || r.rent <= max));
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** Plain-text room lines for model prompts (no personal data): "Room 1 (Back bedroom): $1,100/mo, from 2027-01-15, private bath". */
export function roomsPromptLines(rooms: ListingRoom[] | null | undefined): string[] {
  return openRooms(rooms).map((r) => {
    const bits = [money(r.rent) + '/mo'];
    if (r.available_date) bits.push('from ' + r.available_date);
    if (r.private_bath) bits.push('private bath');
    if (r.size_sqft) bits.push(r.size_sqft + ' sq ft');
    const name = r.label ? 'Room ' + r.position + ' (' + r.label.replace(/[\r\n]+/g, ' ').slice(0, ROOM_LABEL_MAX) + ')' : 'Room ' + r.position;
    return name + ': ' + bits.join(', ');
  });
}
