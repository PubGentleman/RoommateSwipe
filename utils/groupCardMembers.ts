/**
 * Group card member previews (Dec 27 2026, Errol: "you can't click on the roommate group cards" and "display the people
 * inside the group right on the group card preview").
 *
 * Pure helpers shared by mobile web, desktop web, native iOS and native Android:
 *  - first names + "Maya, Jordan" / "Maya, Jordan + 1" labels for the avatar stack on a group card;
 *  - which member facts a viewer may see (Fair Housing: host / landlord / broker / agent / company accounts never see a
 *    renter's age, gender or occupation).
 * Only public profile columns are ever read (see services/groupMemberPreviewService.ts).
 */
import { viewerIsHostSide, renterAgeForViewer, type AgeViewer } from './ageDisplay';

export interface GroupCardMember {
  id: string;
  name: string;
  photo: string | null;
  role?: string | null;
}

export function firstNameOf(name?: string | null): string {
  const n = String(name || '').trim();
  if (!n) return 'Member';
  // "Maya R." -> "Maya"; never show more than the first word.
  return n.split(/\s+/)[0] || 'Member';
}

/** "Maya", "Maya, Jordan", "Maya, Jordan + 1". Empty string when nobody is known. */
export function formatMemberNames(members: { name?: string | null }[], maxNames = 2): string {
  const names = (members || []).map((m) => firstNameOf(m?.name)).filter(Boolean);
  if (names.length === 0) return '';
  const shown = names.slice(0, Math.max(1, maxNames));
  const extra = names.length - shown.length;
  return extra > 0 ? `${shown.join(', ')} + ${extra}` : shown.join(', ');
}

/** True when the viewer is a host-side account (landlord, broker, agent, company) that must not see renter demographics. */
export function viewerHidesMemberDemographics(viewer: AgeViewer): boolean {
  return viewerIsHostSide(viewer);
}

export interface MemberFactsInput {
  id: string;
  role?: string | null;
  age?: unknown;
  birthday?: unknown;
  occupation?: string | null;
  gender?: string | null;
  bio?: string | null;
}

export interface MemberFacts {
  age: number | null;
  occupation: string | null;
  bio: string | null;
}

function cleanText(v: unknown, max: number): string | null {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!s) return null;
  // Free text can carry contact details; never surface emails / phone numbers on a group preview.
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(s) || /(\+?\d[\d\s().-]{7,}\d)/.test(s)) return null;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Age / occupation / bio snippet for one member, with the Fair Housing boundary applied for the viewer. */
export function memberFactsForViewer(viewer: AgeViewer, m: MemberFactsInput): MemberFacts {
  const hide = viewerHidesMemberDemographics(viewer);
  const age = hide ? null : renterAgeForViewer(viewer, { id: m.id, role: m.role ?? 'renter', age: m.age, birthday: m.birthday });
  const occupation = hide ? null : cleanText(m.occupation, 40);
  return { age, occupation, bio: cleanText(m.bio, 120) };
}

/** "27 · Nurse" style line, skipping whatever is missing or hidden. */
export function memberFactsLine(f: MemberFacts): string {
  return [f.age != null ? String(f.age) : null, f.occupation].filter(Boolean).join(' · ');
}

/** "2 of 4 spots filled" */
export function spotsFilledLabel(count: number, max: number): string {
  const c = Math.max(0, Number(count) || 0);
  const m = Math.max(c, Number(max) || 4);
  return `${c} of ${m} spots filled`;
}
