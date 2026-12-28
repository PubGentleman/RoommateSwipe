import { useEffect, useMemo, useState } from 'react';
import { loadG1Enrichment, loadG1Shortlist, type G1Enrichment, type G1ShortlistItem } from '../services/groupG1Service';
import { budgetFigures, groupForViewer, groupVibes, type G1Group } from '../utils/groupG1';

export function mergeG1(base: G1Group, e: G1Enrichment | null, host: boolean): G1Group {
  if (!e) return groupForViewer(base, host);
  const c = e.card;
  const members = e.members.length ? e.members : base.members;
  const memberCount = c?.member_count ?? base.memberCount;
  return groupForViewer({
    ...base,
    members,
    memberCount,
    maxMembers: Math.max((base.maxUnknown && c?.max_members) || base.maxMembers || 4, memberCount),
    budgetMin: base.budgetMin ?? c?.budget_min ?? null,
    budgetMax: base.budgetMax ?? c?.budget_max ?? null,
    moveIn: base.moveIn || c?.move_in_date || null,
    city: base.city || c?.city || null,
    neighborhoods: base.neighborhoods.length ? base.neighborhoods : e.neighborhoods,
    bedrooms: base.bedrooms ?? e.bedrooms,
    vibes: groupVibes(members, base.vibes),
    match: host ? base.match ?? null : (e.match ?? base.match ?? null),
    why: host ? base.why ?? null : (base.why || e.why),
    dealbreakers: host ? null : (e.dealbreakers ?? base.dealbreakers ?? null),
  }, host);
}

/** Enriches a G1 group with live member photos, lifestyle and fit. */
export function useG1Group(base: G1Group, viewer: any, opts: { host?: boolean; withFit?: boolean; enabled?: boolean } = {}) {
  const host = !!opts.host;
  const enabled = opts.enabled !== false && !!base.id;
  const [state, setState] = useState<{ id: string; e: G1Enrichment | null }>({ id: '', e: null });
  const fallbackKey = base.members.filter((m) => !m.anonymous).map((m) => m.id).join('.');
  useEffect(() => {
    let live = true;
    if (!enabled) return;
    loadG1Enrichment(base.id, viewer, { host, withFit: opts.withFit, fallback: base.members })
      .then((e) => { if (live) setState({ id: base.id, e }); })
      .catch(() => { if (live) setState({ id: base.id, e: null }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base.id, viewer?.id, host, opts.withFit, enabled, fallbackKey]);
  const e = state.id === base.id ? state.e : null;
  const group = useMemo(() => mergeG1(base, e, host), [base, e, host]);
  return { group, loading: enabled && state.id !== base.id, card: e?.card ?? null };
}

export function useG1Shortlist(g: G1Group | null, viewerId: string | undefined, kind: 'group' | 'preformed' | 'pi_auto' = 'group') {
  const [res, setRes] = useState<{ kind: 'shortlist' | 'fit'; items: G1ShortlistItem[] }>({ kind: 'shortlist', items: [] });
  const perPerson = g ? budgetFigures(g)?.perPerson ?? null : null;
  useEffect(() => {
    let live = true;
    if (!g?.id) return;
    loadG1Shortlist({ id: g.id, city: g.city, perPerson, memberCount: g.memberCount }, viewerId || '', kind).then((r) => { if (live) setRes(r); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g?.id, g?.city, g?.memberCount, perPerson, viewerId, kind]);
  return { items: res.items, title: res.kind === 'fit' && res.items.length ? 'Apartments that fit' : 'Shortlisted apartments' };
}
