/**
 * "Rooms for rent" app helpers (web + phone). Pure. The shared matching helpers live in
 * supabase/functions/_shared/roomsForRent.ts (also used by Edge Functions) and are re-exported here.
 */
import {
  type ListingRoom, ROOM_RENT_MIN, ROOM_RENT_MAX, ROOM_LABEL_MAX, ROOM_NOTES_MAX, ROOM_PHOTOS_MAX,
  openRooms, roomName,
} from '../supabase/functions/_shared/roomsForRent';

export * from '../supabase/functions/_shared/roomsForRent';

/** At most this many rooms can be priced one by one (positions 1..20 leave room for safe re-numbering). */
export const ROOMS_EDITOR_MAX = 10;

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** One editable room in the host editor. id is set for rows that already exist. */
export interface RoomDraft {
  key: string;
  id?: string;
  label: string;
  rent: number | null;
  sizeSqft: string;
  notes: string;
  privateBath: boolean;
  /** MM-DD-YYYY as typed (same format as the web wizard's available date). */
  availableDate: string;
  photoUrls: string[];
  status: 'open' | 'rented';
}

let keySeq = 0;
export function newRoomKey(): string { keySeq += 1; return 'room-' + Date.now().toString(36) + '-' + keySeq; }

export function blankRoomDraft(defaultDate = ''): RoomDraft {
  return { key: newRoomKey(), label: '', rent: null, sizeSqft: '', notes: '', privateBath: false, availableDate: defaultDate, photoUrls: [], status: 'open' };
}

/** Typed digits -> "MM-DD-YYYY". */
export function formatRoomDateInput(raw: string): string {
  const d = (raw || '').replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return d.slice(0, 2) + '-' + d.slice(2);
  return d.slice(0, 2) + '-' + d.slice(2, 4) + '-' + d.slice(4);
}

/** "MM-DD-YYYY" (or ISO) -> "YYYY-MM-DD"; '' when empty; null when invalid. */
export function roomDateToIso(v: string): string | null | '' {
  const s = (v || '').trim();
  if (!s) return '';
  let y: number, m: number, d: number;
  const us = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (us) { m = +us[1]; d = +us[2]; y = +us[3]; } else if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3]; } else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (y < 2020 || y > 2100) return null;
  return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

/** "YYYY-MM-DD" -> "MM-DD-YYYY" for the input. */
export function isoToRoomDateInput(iso: string | null | undefined): string {
  const m = (iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[2] + '-' + m[3] + '-' + m[1] : '';
}

/** "Jan 15" / "Jan 15, 2028" (other year) / "Now" when on or before today. */
export function roomDateText(iso: string | null | undefined, today: Date = new Date()): string {
  const m = (iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return 'Now';
  const t = today.toISOString().slice(0, 10);
  if (iso!.slice(0, 10) <= t) return 'Now';
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const mon = dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return +m[1] === today.getUTCFullYear() ? mon + ' ' + +m[3] : mon + ' ' + +m[3] + ', ' + m[1];
}

export function roomToDraft(r: ListingRoom): RoomDraft {
  return {
    key: r.id, id: r.id, label: r.label ?? '', rent: r.rent, sizeSqft: r.size_sqft ? String(r.size_sqft) : '', notes: r.notes ?? '',
    privateBath: !!r.private_bath, availableDate: isoToRoomDateInput(r.available_date), photoUrls: [...(r.photo_urls ?? [])], status: r.status,
  };
}

/**
 * Keep the editor's room count equal to the listing's open rooms (bedrooms - host - people living there).
 * Extra rooms drop from the end (rented rooms are kept first, since they record a real tenancy); missing ones are added blank.
 */
export function resizeRoomDrafts(drafts: RoomDraft[], openCount: number, defaultDate = ''): RoomDraft[] {
  const n = Math.max(0, Math.min(ROOMS_EDITOR_MAX, Math.round(openCount || 0)));
  if (drafts.length === n) return drafts;
  if (drafts.length < n) {
    const next = [...drafts];
    while (next.length < n) next.push(blankRoomDraft(defaultDate));
    return next;
  }
  const keepRented = drafts.filter((d) => d.status === 'rented');
  const open = drafts.filter((d) => d.status !== 'rented');
  const kept = [...keepRented.slice(0, n), ...open].slice(0, n);
  return drafts.filter((d) => kept.includes(d));
}

export interface RoomsValidation {
  ok: boolean;
  /** Per room key -> messages. */
  errors: Record<string, string[]>;
  /** One sentence for the wizard's error line, or null. */
  message: string | null;
}

/** Validate the editor. depositAmount is the listing deposit when the host chose a set amount (NY: max one month's rent per room). */
export function validateRoomDrafts(
  drafts: RoomDraft[],
  opts: { openRooms: number; depositAmount?: number | null; listingPhotos?: string[] },
): RoomsValidation {
  const errors: Record<string, string[]> = {};
  const push = (k: string, m: string) => { (errors[k] = errors[k] || []).push(m); };
  if (opts.openRooms < 2) return { ok: false, errors, message: 'Price rooms one by one only when 2 or more rooms are open.' };
  if (opts.openRooms > ROOMS_EDITOR_MAX) return { ok: false, errors, message: 'Per-room prices work for up to ' + ROOMS_EDITOR_MAX + ' open rooms.' };
  if (drafts.length !== opts.openRooms) return { ok: false, errors, message: 'Add all ' + opts.openRooms + ' open rooms.' };
  const photos = new Set(opts.listingPhotos ?? []);
  drafts.forEach((d, i) => {
    const name = d.label.trim() || 'Room ' + (i + 1);
    if (d.rent == null || !(d.rent > 0)) push(d.key, 'Enter the rent for ' + name + '.');
    else if (d.rent < ROOM_RENT_MIN || d.rent > ROOM_RENT_MAX) push(d.key, name + ': rent must be between ' + money(ROOM_RENT_MIN) + ' and ' + money(ROOM_RENT_MAX) + '.');
    else if (opts.depositAmount != null && opts.depositAmount > 0 && opts.depositAmount > d.rent) {
      push(d.key, name + ": the " + money(opts.depositAmount) + " deposit is more than one month's rent for this room (" + money(d.rent) + "). Lower the deposit or raise this room's rent.");
    }
    if (d.label.trim().length > ROOM_LABEL_MAX) push(d.key, name + ': keep the name under ' + ROOM_LABEL_MAX + ' characters.');
    if (d.notes.trim().length > ROOM_NOTES_MAX) push(d.key, name + ': keep notes under ' + ROOM_NOTES_MAX + ' characters.');
    if (d.sizeSqft.trim()) {
      const s = Number(d.sizeSqft.replace(/[^0-9]/g, ''));
      if (!(s > 0 && s <= 10000)) push(d.key, name + ': size must be between 1 and 10,000 sq ft.');
    }
    if (roomDateToIso(d.availableDate) === null) push(d.key, name + ': enter the available date as MM-DD-YYYY.');
    if (d.photoUrls.length > ROOM_PHOTOS_MAX) push(d.key, name + ': pick up to ' + ROOM_PHOTOS_MAX + ' photos.');
    if (opts.listingPhotos && d.photoUrls.some((u) => !photos.has(u))) push(d.key, name + ': a picked photo was removed from the listing. Pick again.');
  });
  const seen = new Set<string>();
  for (const d of drafts) {
    const l = d.label.trim().toLowerCase();
    if (!l) continue;
    if (seen.has(l)) push(d.key, 'Two rooms are both named "' + d.label.trim() + '". Give each room its own name.');
    seen.add(l);
  }
  const first = Object.values(errors)[0]?.[0] ?? null;
  return { ok: !first, errors, message: first };
}

/** listings.rent to save while rooms are priced one by one: total of the OPEN rooms (all rooms when none is open). */
export function listingRentFromDrafts(drafts: RoomDraft[]): number | null {
  const open = drafts.filter((d) => d.status !== 'rented' && d.rent && d.rent > 0);
  const use = open.length ? open : drafts.filter((d) => d.rent && d.rent > 0);
  return use.length ? use.reduce((s, d) => s + (d.rent as number), 0) : null;
}

/** Cheapest open draft rent (deposit cap preview). */
export function cheapestDraftRent(drafts: RoomDraft[]): number | null {
  const r = drafts.filter((d) => d.status !== 'rented' && d.rent && d.rent > 0).map((d) => d.rent as number);
  return r.length ? Math.min(...r) : null;
}

/** Row payload for listing_rooms (position = order in the editor). */
export function draftToRow(d: RoomDraft, listingId: string, position: number): Record<string, any> {
  const iso = roomDateToIso(d.availableDate);
  const size = Number(d.sizeSqft.replace(/[^0-9]/g, ''));
  return {
    listing_id: listingId,
    position,
    label: d.label.trim() || null,
    rent: Math.round(d.rent as number),
    size_sqft: d.sizeSqft.trim() && size > 0 ? size : null,
    notes: d.notes.trim() || null,
    private_bath: !!d.privateBath,
    available_date: iso ? iso : null,
    photo_urls: d.photoUrls,
    status: d.status,
  };
}

// ---------------------------------------------------------------- renter-side text

/** Card price line: "Rooms from $1,100" (several open rooms, different prices), "$1,100/room" (same price), null (no rooms). */
export function roomsCardPrice(input: { rooms?: ListingRoom[] | null; roomsFromRent?: number | null; openRoomsCount?: number | null }): string | null {
  if (input.rooms && input.rooms.length) {
    const o = openRooms(input.rooms);
    if (!o.length) return null;
    const min = Math.min(...o.map((r) => r.rent)), max = Math.max(...o.map((r) => r.rent));
    return min === max ? money(min) + '/room' : 'Rooms from ' + money(min);
  }
  if (input.roomsFromRent && input.roomsFromRent > 0 && (input.openRoomsCount ?? 0) > 0) return 'Rooms from ' + money(input.roomsFromRent);
  return null;
}

/** Combined monthly total for multi-room listings (e.g. "$3,100/mo total"). Uses open rooms when any are open. Returns null for 0-1 rooms. */
export function roomsTotalText(rooms: ListingRoom[] | null | undefined): string | null {
  if (!rooms || rooms.length < 2) return null;
  const open = openRooms(rooms);
  const use = open.length ? open : rooms;
  if (use.length < 2) return null;
  const total = use.reduce((sum, r) => sum + (Number.isFinite(r.rent) && r.rent > 0 ? r.rent : 0), 0);
  return total > 0 ? money(total) + '/mo total' : null;
}

/** Range or single monthly rent across room drafts (e.g. "$1,450–$1,650/mo" for unequal rents, "$1,500/mo" if equal). */
export function roomsRangeText(rents: readonly (number | null | undefined)[]): string | null {
  const valid = rents.filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0);
  if (!valid.length) return null;
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  return min === max ? money(min) + '/mo' : money(min) + '–' + money(max) + '/mo';
}

/** Chip label for host listing cards so multi-room / rented-room listings never show a vague "Room". */
export function roomListingChipLabel(p: {
  roomType?: string | null;
  openRoomsCount?: number | null;
  rooms?: readonly ListingRoom[] | null;
}): { label: string; hasRooms: boolean } {
  const list = Array.isArray(p.rooms) ? p.rooms : [];
  const openRoomsCnt = typeof p.openRoomsCount === 'number'
    ? p.openRoomsCount
    : list.length
      ? openRooms(list as ListingRoom[]).length
      : 0;
  const hasAnyRoomRows = list.length > 0;
  if (hasAnyRoomRows && openRoomsCnt === 0) {
    return { label: 'All rented', hasRooms: true };
  }
  if (openRoomsCnt >= 2) {
    return { label: `${openRoomsCnt} rooms`, hasRooms: true };
  }
  if (hasAnyRoomRows && openRoomsCnt === 1) {
    const onlyOpen = openRooms(list as ListingRoom[])[0];
    const customLabel = onlyOpen?.label?.trim();
    const rentedCount = list.filter((r) => r.status === 'rented').length;
    if (customLabel) return { label: rentedCount > 0 ? `${customLabel} open` : customLabel, hasRooms: true };
    return { label: rentedCount > 0 ? '1 room open' : 'Room', hasRooms: true };
  }
  const hasRooms = openRoomsCnt > 0 || p.roomType !== 'entire';
  const label = p.roomType === 'shared_room' ? 'Shared' : hasRooms ? 'Room' : 'Entire';
  return { label, hasRooms };
}

/** "2 of 3 rooms open" style line for cards / detail. */
export function roomsOpenText(rooms: ListingRoom[] | null | undefined): string | null {
  if (!rooms || !rooms.length) return null;
  const o = openRooms(rooms).length;
  if (o === 0) return 'All rooms rented';
  return o === rooms.length ? o + (o === 1 ? ' room open' : ' rooms open') : o + ' of ' + rooms.length + ' rooms open';
}

/** Short detail line for one room: "120 sq ft · Private bath · Available Jan 15". */
export function roomMetaText(r: ListingRoom, today?: Date): string {
  const bits: string[] = [];
  if (r.size_sqft) bits.push(r.size_sqft.toLocaleString('en-US') + ' sq ft');
  if (r.private_bath) bits.push('Private bath');
  if (r.status === 'rented') bits.push('Rented');
  else bits.push(roomDateText(r.available_date, today) === 'Now' ? 'Available now' : 'Available ' + roomDateText(r.available_date, today));
  return bits.join(' · ');
}

/** Room names for a host inquiry line: "Wants: Back bedroom ($1,100), Room 3 ($1,500)". null = whole listing. */
/** Concise room choice label without "Wants: " prefix: "Room B ($1,650/mo)" (or comma-separated). null = none. */
export function roomChoiceSummary(roomIds: string[], rooms: ListingRoom[]): string | null {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const picked = roomIds.map((id) => byId.get(id)).filter((r): r is ListingRoom => !!r);
  if (!picked.length) return null;
  return picked.sort((a, b) => a.position - b.position).map((r) => roomName(r) + ' (' + money(r.rent) + '/mo)').join(', ');
}

export function wantedRoomsText(roomIds: string[], rooms: ListingRoom[]): string | null {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const picked = roomIds.map((id) => byId.get(id)).filter((r): r is ListingRoom => !!r);
  if (!picked.length) return null;
  return 'Wants: ' + picked.sort((a, b) => a.position - b.position).map((r) => roomName(r) + ' (' + money(r.rent) + ')').join(', ');
}


/**
 * bugfix-batch-1222: save order for an edit that changes room rents and the security deposit together.
 * The listing is normally saved first, then its rooms. But the draft-195 trigger on listings refuses a deposit above the
 * cheapest SAVED room, so raising the room rents and the deposit in one save failed even when the new deposit was within
 * one month of the new cheapest room. Saving the rooms first is safe in that case only if no new room rent is below the
 * deposit currently saved (the room trigger checks the saved deposit). Returns true when the rooms must be saved first.
 */
export function roomsFirstOnSave(args: {
  /** Deposit being saved: mode 'amount' with an amount, else no cap applies. */
  nextDepositMode?: string | null;
  nextDepositAmount?: number | null;
  /** Deposit currently saved on the listing. */
  savedDepositMode?: string | null;
  savedDepositAmount?: number | null;
  /** Rents of the room rows currently saved (all rooms, as the trigger reads them). */
  savedRoomRents: number[];
  /** Rents of the rooms being saved (all rooms). */
  nextRoomRents: number[];
}): boolean {
  const nextDep = args.nextDepositMode === 'amount' && args.nextDepositAmount != null && args.nextDepositAmount > 0 ? args.nextDepositAmount : null;
  if (nextDep == null) return false;
  const saved = args.savedRoomRents.filter((r) => Number.isFinite(r) && r > 0);
  if (!saved.length) return false; // no saved rooms: the listing update has nothing to compare against
  const savedCheapest = Math.min(...saved);
  if (nextDep <= savedCheapest) return false; // listing first is fine
  const savedDep = args.savedDepositMode === 'amount' && args.savedDepositAmount != null && args.savedDepositAmount > 0 ? args.savedDepositAmount : null;
  const next = args.nextRoomRents.filter((r) => Number.isFinite(r) && r > 0);
  if (!next.length) return false;
  // Rooms first only works if every new room rent is at least the deposit that is still saved.
  return savedDep == null || Math.min(...next) >= savedDep;
}

