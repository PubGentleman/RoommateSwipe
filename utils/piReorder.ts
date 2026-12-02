/**
 * Pi (AI) may only REORDER a landlord's renter list. It never removes anyone (Legal gap G1).
 * Recommended ids come first, in Pi's order; everyone else follows in their existing order. Same length in, same length out.
 */
export function reorderWithPiFirst<T extends { id: string }>(list: readonly T[], piOrder: readonly string[] | ReadonlySet<string> | ReadonlyMap<string, unknown>): T[] {
  const order: string[] = Array.isArray(piOrder) ? [...(piOrder as readonly string[])] : [...(piOrder as ReadonlySet<string> | ReadonlyMap<string, unknown>).keys?.() ?? []];
  if (order.length === 0) return [...list];
  const rank = new Map<string, number>();
  order.forEach((id, i) => { if (!rank.has(id)) rank.set(id, i); });
  const recommended: Array<{ item: T; r: number }> = [];
  const rest: T[] = [];
  for (const item of list) {
    const r = rank.get(item.id);
    if (r === undefined) rest.push(item);
    else recommended.push({ item, r });
  }
  recommended.sort((a, b) => a.r - b.r);
  return [...recommended.map((x) => x.item), ...rest];
}

/** How many of the visible renters Pi put first (for "N suggested of M" copy). */
export function piSuggestedCount<T extends { id: string }>(list: readonly T[], piIds: ReadonlySet<string> | ReadonlyMap<string, unknown>): number {
  let n = 0;
  for (const x of list) if ((piIds as any).has(x.id)) n++;
  return n;
}
