/**
 * fixes-1215b: small pure helpers for the web group pages. Unit tested in tests/groupWeb1215b.test.ts.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route id param, or undefined when it is missing or a stringified "undefined"/"null"/non-uuid (was a uuid error dialog). */
export function cleanRouteId(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return UUID_RE.test(s) ? s : undefined;
}

/** Params for navigating to WebGroupInfo: the path needs `id` (/group/:id/info); groupId kept for older readers. */
export function groupInfoParams(groupId: string): { id: string; groupId: string } {
  return { id: groupId, groupId };
}

/** Whether the viewer gets admin controls (Remove) on this member row. Same rule as GroupInfoScreen on the phone. */
export function canManageMember(i: {
  viewerIsAdmin: boolean;
  viewerId?: string | null;
  member: { id?: string | null; isAdmin?: boolean; isHost?: boolean } | null | undefined;
  groupType?: string | null;
}): boolean {
  if (!i.viewerIsAdmin || !i.viewerId || !i.member?.id) return false;
  if (i.member.id === i.viewerId) return false;     // leave, not remove
  if (i.member.isAdmin) return false;               // admins can't remove admins
  if (i.member.isHost) return false;                // the host of an inquiry group isn't removable
  if (i.groupType === 'listing_inquiry') return false;
  return true;
}

/** The group invite link people can open to join (same as the group info page). */
export function groupInviteUrl(origin: string | null | undefined, code: string): string {
  const base = (origin || 'https://rhome-web-preview.pages.dev').replace(/\/+$/, '');
  return `${base}/groups/accept?code=${encodeURIComponent(code)}`;
}
