/**
 * "Rooms for rent" (per-room price + availability for multi-room listings), Dec 15 2026. Errol approved the build; it stays
 * OFF until draft 195 is applied and Errol says go.
 *
 *  ROOMS_FOR_RENT_ENABLED   default FALSE. Set EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED=true (literal read so Expo inlines it) to show
 *                           the host room editor, per-room status, "Rooms from $X" cards, the room list on listing detail,
 *                           room-specific "I'm Interested", and per-room budget / move-in fit. Edge Functions read their own
 *                           env ROOMS_FOR_RENT_ENABLED (supabase/functions/_shared/roomsForRent.ts).
 * With the flag off nothing reads or writes listing_rooms / listing_room_interests, so the app works before draft 195 exists.
 */
import { noLicenseFlagValue } from './noLicenseFlags';

export const ROOMS_FOR_RENT_ENABLED: boolean = noLicenseFlagValue(process.env.EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED, false);
