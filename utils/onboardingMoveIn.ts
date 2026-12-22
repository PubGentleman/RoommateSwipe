/**
 * Move-in date step in renter onboarding (onboard-fix-1215).
 * The matching-gaps build added a required "Your move" step (move-in date + budget + lease), but it only shows while
 * MATCHING_GAPS_ENABLED is on, and that stays off until draft 193 is applied. profiles.move_in_date itself is an existing
 * column, so while the flag is off onboarding still asks for the move-in date and saves only that column.
 */
import { moveBasicsMissing, moveBasicsProblem, todayIso, type MoveBasicsForm } from '../supabase/functions/_shared/matching/moveBasics';

const isoDate = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** True when the renter has already answered the move step, so it can be skipped. */
export function moveInStepDone(row: Record<string, any> | null | undefined, matchingGapsEnabled: boolean): boolean {
  if (matchingGapsEnabled) return moveBasicsMissing(row).length === 0;
  return !!isoDate((row ?? {}).move_in_date ?? (row ?? {}).moveInDate);
}

/** Problem with a move-in date alone, or null. Same date rules as moveBasicsProblem (today..+2 years, a saved past date allowed). */
export function moveInDateProblem(date: string | null | undefined, opts: { now?: Date; savedMoveIn?: string | null } = {}): string | null {
  const f: MoveBasicsForm = { moveInDate: String(date ?? ''), budgetMax: 1000, noLimit: false, lease: null, leaseFlexible: null };
  const p = moveBasicsProblem(f, opts);
  return p;
}

/** profiles columns to write when only the move-in date was asked. */
export function moveInDateToSave(date: string | null | undefined): { move_in_date: string | null } {
  return { move_in_date: isoDate(date) };
}

export { todayIso };
