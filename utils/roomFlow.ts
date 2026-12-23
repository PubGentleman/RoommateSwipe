/**
 * "Who lives here now?" helpers for the host listing wizards (web + phone), Dec 14 2026.
 * UI only: nothing here changes what is stored.
 *
 * The database computes listings.rooms_available as a GENERATED column:
 *   bedrooms - (host_lives_in ? 1 : 0) - existing_roommates_count
 * and the matcher (match-groups-to-listings) only uses listings with rooms_available > 0.
 * Pi treats listings.rent as the TOTAL for the open rooms and splits it:
 *   share per person = rent / max(1, rooms_available || bedrooms)
 */

export type RoomFlowInput = {
  bedrooms: number | string | null | undefined;
  hostLivesIn: boolean | null | undefined;
  existingRoommates: number | string | null | undefined;
};

const toInt = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** True once the host has typed a bedrooms value (so an empty form doesn't say "0 rooms open"). */
export function hasBedrooms(bedrooms: RoomFlowInput['bedrooms']): boolean {
  if (bedrooms === null || bedrooms === undefined) return false;
  return String(bedrooms).trim() !== '';
}

/** Same formula as the generated listings.rooms_available column. */
export function openRoomsFor(input: RoomFlowInput): number {
  return toInt(input.bedrooms) - (input.hostLivesIn ? 1 : 0) - Math.max(0, toInt(input.existingRoommates));
}

/** People living in the unit now, counting the host when they live there. */
export function peopleLivingNow(input: RoomFlowInput): number {
  return (input.hostLivesIn ? 1 : 0) + Math.max(0, toInt(input.existingRoommates));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Live summary line, e.g.
 *  - "2 people will live here: you plus 1 roommate. 1 room open."
 *  - "3-bedroom, nobody living here now. 3 rooms open."
 * Returns null until bedrooms is filled in.
 */
export function roomFlowSummary(input: RoomFlowInput): string | null {
  if (!hasBedrooms(input.bedrooms)) return null;
  const br = toInt(input.bedrooms);
  const open = openRoomsFor(input);
  const others = Math.max(0, toInt(input.existingRoommates));
  const openText = open > 0 ? `${plural(open, 'room', 'rooms')} open.` : 'No rooms open.';

  if (input.hostLivesIn) {
    if (others === 0) return `1 person lives here now: you. ${openText}`;
    return `${plural(1 + others, 'person', 'people')} will live here: you plus ${plural(others, 'roommate', 'roommates')}. ${openText}`;
  }
  if (others === 0) return `${br}-bedroom, nobody living here now. ${openText}`;
  return `${plural(others, 'person lives', 'people live')} here now. ${openText}`;
}

/** Inline error when no room would be open, else null. */
export function roomFlowError(input: RoomFlowInput): string | null {
  if (!hasBedrooms(input.bedrooms)) return null;
  if (openRoomsFor(input) > 0) return null;
  const br = toInt(input.bedrooms);
  const people = peopleLivingNow(input);
  if (people === 0) return `With ${plural(br, 'bedroom', 'bedrooms')}, there's no room to rent.`;
  return `With ${plural(br, 'bedroom', 'bedrooms')} and ${plural(people, 'person', 'people')} living here, there's no room to rent.`;
}

/** Label for the "other people" count; adapts to whether the host lives there. */
export function othersLiveHereLabel(hostLivesIn: boolean, professional = false): string {
  if (professional) return 'How many people live here now?';
  return hostLivesIn ? 'How many other people live here now, besides you?' : 'How many other people live here now?';
}

export type RentLabelInfo = {
  label: string;
  /** "≈ $X per room" when the rent is a total split across more than one open room. */
  perRoomHint: string | null;
  /** Open rooms used for the label (null when not applicable / bedrooms not entered yet). */
  openRooms: number | null;
};

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const toNum = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Rent label that matches what matching does with the stored rent.
 *  - Entire unit: "Monthly rent" (the whole place).
 *  - Exactly 1 room open: "Rent for this room".
 *  - More than 1 room open: total monthly rent for the N open rooms, plus "≈ $X per room".
 * The stored value is unchanged.
 */
export function rentLabelFor(
  input: RoomFlowInput,
  rent: number | string | null | undefined,
  opts: { entire?: boolean } = {},
): RentLabelInfo {
  if (opts.entire) return { label: 'Monthly rent', perRoomHint: null, openRooms: null };
  if (!hasBedrooms(input.bedrooms)) return { label: 'Monthly rent', perRoomHint: null, openRooms: null };
  const open = openRoomsFor(input);
  if (open === 1) return { label: 'Rent for this room', perRoomHint: null, openRooms: 1 };
  if (open > 1) {
    const r = toNum(rent);
    return {
      label: `Total monthly rent for the ${open} open rooms`,
      perRoomHint: r > 0 ? `≈ ${money(r / open)} per room` : null,
      openRooms: open,
    };
  }
  return { label: 'Monthly rent', perRoomHint: null, openRooms: open };
}

/** Short rent note for Review screens, e.g. "Rent for this room", "Total for 2 open rooms · ≈ $1,200 per room", or "$1,450–$1,650/mo · $3,100 total" for unequal per-room rents. */
export function reviewRentNote(
  input: RoomFlowInput,
  rent: number | string | null | undefined,
  opts: { entire?: boolean; roomRents?: readonly (number | null | undefined)[] } = {},
): string | null {
  const validRoomRents = (opts.roomRents || []).filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0);
  if (!opts.entire && validRoomRents.length >= 2) {
    const min = Math.min(...validRoomRents);
    const max = Math.max(...validRoomRents);
    const total = validRoomRents.reduce((s, r) => s + r, 0);
    if (min !== max) {
      return `${money(min)}–${money(max)}/mo · ${money(total)} total for ${validRoomRents.length} open rooms`;
    }
    return `${money(min)}/mo each · ${money(total)} total for ${validRoomRents.length} open rooms`;
  }
  const info = rentLabelFor(input, rent, opts);
  if (info.openRooms === 1) return 'Rent for this room';
  if (info.openRooms && info.openRooms > 1) {
    return `Total for ${info.openRooms} open rooms${info.perRoomHint ? ` · ${info.perRoomHint}` : ''}`;
  }
  return null;
}
