// group-invites-1215: how well a viewer fits a group, per member and overall. Web and native both call this with profiles built
// by the same mapper (screens/web/_matchMappers), so the numbers agree. Scoring is the canonical scoreRoommate (no protected
// classes; gender only through the existing roommate-to-roommate opt-in rule inside scoreMatch).
import { scoreRoommate } from './matchingAlgorithm';
import type { RoommateProfile, User } from '../types/models';

export interface MemberFit { id: string; score: number; dealbreaker: boolean }
export interface GroupFit { overall: number | null; members: MemberFit[]; dealbreakers: number }

export function groupFitForViewer(viewer: User, members: RoommateProfile[], viewerId?: string): GroupFit {
  const vid = viewerId || (viewer as any)?.id;
  const rows: MemberFit[] = [];
  for (const m of members) {
    if (!m || m.id === vid) continue;
    try {
      const r: any = scoreRoommate(viewer, m);
      rows.push({ id: m.id, score: Math.round(Number(r?.score) || 0), dealbreaker: !!r?.dealbreaker });
    } catch {
      /* a member with an unreadable profile is left out of the average */
    }
  }
  const overall = rows.length ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : null;
  return { overall, members: rows, dealbreakers: rows.filter((r) => r.dealbreaker).length };
}
