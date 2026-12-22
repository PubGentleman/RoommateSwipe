
export interface GroupMemberUnit {
  is_couple?: boolean;
  isCouple?: boolean;
  is_host?: boolean;
  isHost?: boolean;
  user_id?: string | null;
  userId?: string | null;
  id?: string | null;
  partner_user_id?: string | null;
  partnerUserId?: string | null;
}

/**
 * bugfix-batch-1222: rooms a group needs, counting a couple as ONE room.
 * A couple is two members: linked by partner_user_id when known, otherwise paired among members marked "couple"
 * (the group-info heart marks one member at a time, so one marked member of a pair used to count as 2 rooms).
 * A marked member whose partner is not in the group still needs one room for the couple.
 */
export function getGroupUnitCount(members: GroupMemberUnit[]): number {
  const nonHost = members.filter(m => !m.is_host && !m.isHost);
  const idOf = (m: GroupMemberUnit): string | null => {
    const v = m.user_id ?? m.userId ?? m.id;
    return v == null ? null : String(v);
  };
  const partnerOf = (m: GroupMemberUnit): string | null => {
    const v = m.partner_user_id ?? m.partnerUserId;
    return v == null ? null : String(v);
  };
  const isCouple = (m: GroupMemberUnit) => !!(m.is_couple || m.isCouple);
  const byId = new Map<string, number>();
  nonHost.forEach((m, i) => { const id = idOf(m); if (id && !byId.has(id)) byId.set(id, i); });
  const used = new Set<number>();
  let rooms = 0;
  // 1) Explicit partner links inside the group.
  nonHost.forEach((m, i) => {
    if (used.has(i)) return;
    const pid = partnerOf(m);
    const j = pid != null ? byId.get(pid) : undefined;
    if (j != null && j !== i && !used.has(j)) { used.add(i); used.add(j); rooms += 1; }
  });
  // Also: someone who names this member as partner.
  nonHost.forEach((m, i) => {
    if (used.has(i)) return;
    const id = idOf(m);
    if (!id) return;
    const j = nonHost.findIndex((o, k) => k !== i && !used.has(k) && partnerOf(o) === id);
    if (j >= 0) { used.add(i); used.add(j); rooms += 1; }
  });
  // 2) Members marked couple whose partner is outside the group: one room, alone.
  nonHost.forEach((m, i) => {
    if (used.has(i) || !isCouple(m)) return;
    const pid = partnerOf(m);
    if (pid != null && !byId.has(pid)) { used.add(i); rooms += 1; }
  });
  // 3) Remaining members marked couple: pair them with each other, then a lone one with an unmarked member.
  const marked = nonHost.map((m, i) => i).filter((i) => !used.has(i) && isCouple(nonHost[i]));
  while (marked.length >= 2) { used.add(marked.pop()!); used.add(marked.pop()!); rooms += 1; }
  if (marked.length === 1) {
    const i = marked.pop()!;
    used.add(i); rooms += 1;
    const k = nonHost.findIndex((o, idx) => !used.has(idx) && !isCouple(o) && partnerOf(o) == null);
    if (k >= 0) used.add(k);
  }
  // 4) Everyone else needs their own room.
  nonHost.forEach((_, i) => { if (!used.has(i)) rooms += 1; });
  return rooms;
}

export function getGroupRoomsNeeded(members: GroupMemberUnit[]): number {
  return getGroupUnitCount(members);
}

export function getGroupCompositionLabel(members: GroupMemberUnit[]): string {
  const nonHost = members.filter(m => !m.is_host && !m.isHost);
  const couples = nonHost.filter(m => m.is_couple || m.isCouple).length;
  const singles = nonHost.length - couples;
  const roomsNeeded = getGroupUnitCount(members);

  const parts: string[] = [];
  if (couples > 0) parts.push(`${couples} couple${couples > 1 ? 's' : ''}`);
  if (singles > 0) parts.push(`${singles} single${singles > 1 ? 's' : ''}`);

  return `${parts.join(' + ')} · ${roomsNeeded} room${roomsNeeded !== 1 ? 's' : ''} needed`;
}

export function canGroupFitListing(
  members: GroupMemberUnit[],
  roomsAvailable: number | null | undefined
): 'fits' | 'too_big' | 'unknown' {
  if (roomsAvailable == null || roomsAvailable <= 0) return 'unknown';
  const needed = getGroupRoomsNeeded(members);
  return needed <= roomsAvailable ? 'fits' : 'too_big';
}
