/**
 * Format a group's budget range cleanly, handling one-sided min or max bounds.
 */
export function formatGroupBudget(g: { budget_min?: number | null; budget_max?: number | null } | null | undefined): string {
  const lo = g?.budget_min != null && Number.isFinite(Number(g.budget_min)) && Number(g.budget_min) > 0 ? Number(g.budget_min) : null;
  const hi = g?.budget_max != null && Number.isFinite(Number(g.budget_max)) && Number(g.budget_max) > 0 ? Number(g.budget_max) : null;
  if (lo != null && hi != null) {
    return `$${lo.toLocaleString()}–$${hi.toLocaleString()}`;
  }
  if (hi != null) return `Up to $${hi.toLocaleString()}`;
  if (lo != null) return `From $${lo.toLocaleString()}`;
  return 'Budget TBD';
}
