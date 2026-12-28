/**
 * Roommate Detail photo hero — horizontal swipe / drag / wheel decisions (Dec 28 2026).
 * Shared logic for mobile web + desktop web (screens/web/WebRoommateDetailScreen.tsx).
 * Native iOS + Android page the same hero with a horizontal paging ScrollView
 * (screens/renter/RoommatesScreen.tsx profile-detail modal).
 */

/** Minimum horizontal travel (px) before a swipe or drag changes the photo. */
export const PHOTO_SWIPE_THRESHOLD_PX = 35;

/**
 * Which way a finished gesture moves the photo.
 *  +1 = next photo (finger / pointer moved left, dx < 0)
 *  -1 = previous photo (moved right, dx > 0)
 *   0 = not a horizontal swipe: too short, or vertical movement is at least as large,
 *       so vertical page scrolling is never treated as a photo swipe.
 */
export function photoSwipeStep(dx: number, dy: number, threshold: number = PHOTO_SWIPE_THRESHOLD_PX): -1 | 0 | 1 {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < threshold) return 0;
  if (ax <= ay) return 0;
  return dx < 0 ? 1 : -1;
}

/** Photo index after stepping, wrapping at both ends. */
export function stepPhotoIndex(current: number, delta: number, count: number): number {
  if (!count || count <= 0) return 0;
  const cur = Math.min(Math.max(Math.trunc(current) || 0, 0), count - 1);
  return (((cur + delta) % count) + count) % count;
}

/** Horizontal trackpad / wheel: same rule as a swipe, but the content moves with the scroll direction. */
export function photoWheelStep(deltaX: number, deltaY: number, threshold: number = PHOTO_SWIPE_THRESHOLD_PX): -1 | 0 | 1 {
  const step = photoSwipeStep(deltaX, deltaY, threshold);
  return step === 0 ? 0 : ((-step) as -1 | 1);
}
