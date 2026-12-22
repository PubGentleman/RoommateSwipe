/**
 * Onboarding room type (onboard-fix-1215). The website wizards used to write users.room_preference, a column that does not
 * exist (PATCH 400, swallowed), so profiles.room_type stayed empty. Room type lives in profiles.room_type, the column
 * matching (utils/apartmentFit.ts, discover filters) and the phone wizard already use.
 * Stored values: 'private' | 'shared' | 'studio' | 'apartment' | 'any' (no preference). Older rows may hold
 * 'private_room' or a comma list ('private,shared') from the phone wizard; those still read back.
 */
export type OnboardingRoomLabel = 'Private room' | 'Shared room' | 'Studio' | 'Whole apartment' | 'Either';

const TO_DB: Record<OnboardingRoomLabel, string> = {
  'Private room': 'private',
  'Shared room': 'shared',
  Studio: 'studio',
  'Whole apartment': 'apartment',
  Either: 'any',
};

/** profiles.room_type value for a wizard choice, or null for an unknown label. */
export function roomLabelToProfileRoomType(label: string | null | undefined): string | null {
  return (label && (TO_DB as Record<string, string>)[label]) || null;
}

/** Wizard label for a stored profiles.room_type, limited to the labels that wizard offers. */
export function profileRoomTypeToLabel(v: string | null | undefined, offered: readonly string[]): string | null {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  const parts = s.split(',').map((x) => x.trim()).filter(Boolean);
  let label: string | null = null;
  if (s === 'any' || s === 'either' || (parts.includes('private') && parts.includes('shared'))) label = 'Either';
  else if (parts.length > 1) label = 'Either';
  else if (s === 'private' || s === 'private_room' || s === 'room') label = 'Private room';
  else if (s === 'shared' || s === 'shared_room') label = 'Shared room';
  else if (s === 'studio') label = 'Studio';
  else if (s === 'apartment' || s === 'entire' || s === 'entire_apartment' || s === 'whole') label = 'Whole apartment';
  return label && offered.includes(label) ? label : null;
}
