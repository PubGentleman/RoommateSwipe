/**
 * CTO-67 (Wave 1): Discover cards counted members with members.length, which is 0 for open groups loaded by RPC (only
 * member_count comes back). Use the server count first, then the loaded list.
 */
export function groupMemberCount(g: { memberCount?: number | null; member_count?: number | null; members?: unknown[] | null } | null | undefined): number {
  if (!g) return 0;
  const server = Number((g as any).memberCount ?? (g as any).member_count);
  if (Number.isFinite(server) && server > 0) return server;
  return Array.isArray(g.members) ? g.members.length : 0;
}
