import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroupById, getGroupMembers, acceptGroupInvite, declineGroupInvite } from '../../services/preformedGroupService';
import type { PreformedGroup, PreformedGroupMember } from '../../types/models';
import { safeInitials } from '../../utils/displayName';
import { parseLocalDate } from '../../utils/dateUtils';
import { PiInviteLayout, type PiInvitePerson } from '../../components/groups/batch5/PiInviteLayout';

function fmtDate(v?: string) {
  const d = parseLocalDate(v);
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;
}

function hoursUntil(v?: string | null): number | null {
  if (!v) return null;
  const t = new Date(v).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (t - Date.now()) / 3600000);
}

/** R17 — Pi group invite on web (Batch 5 shared layout). */
export default function WebPiInviteScreen({ variant = 'pi' }: { variant?: 'pi' | 'ai' } = {}) {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!groupId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [g, ms] = await Promise.all([getGroupById(groupId), getGroupMembers(groupId)]);
      setGroup(g);
      setMembers(ms || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load invite');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);

  const go = (r: string, params?: any) => { try { navigation.navigate(r as any, params); } catch { /* no-op */ } };
  const myRow = useMemo(() => members.find((m) => m.user_id === user?.id), [members, user?.id]);

  const onDecline = async () => {
    if (!user || !groupId) return;
    if (!(await confirmAction('Decline this invite? Pi will look for another match.'))) return;
    setBusy(true);
    try {
      const ok = await declineGroupInvite(user.id, groupId);
      if (!ok) throw new Error('Could not decline');
      notify('Invite declined');
      try { navigation.goBack(); } catch { go('WebGroups'); }
    } catch (e: any) {
      notify(e?.message || 'Could not decline');
    } finally {
      setBusy(false);
    }
  };

  const onAccept = async () => {
    if (!user || !groupId) return;
    setBusy(true);
    try {
      const ok = await acceptGroupInvite(user.id, groupId);
      if (!ok) throw new Error('Could not join group');
      notify('You joined the group');
      go('WebMyGroup', { groupId });
    } catch (e: any) {
      notify(e?.message || 'Could not join');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PiInviteLayout variant={variant} title="" people={[]} state="open" testID="pi-invite-loading" />;
  if (!group) return <PiInviteLayout variant={variant} title="" people={[]} state="not_found" onBackToGroups={() => go('WebGroups')} testID="pi-invite-not-found" />;

  const g: any = group;
  const state = myRow?.status === 'joined' ? 'accepted' : myRow?.status === 'declined' ? 'declined' : 'open';
  const size = group.group_size || members.length;
  const perPerson = (n?: number) => (n && size ? Math.round(n / size) : null);
  const lo = group.combined_budget_min;
  const hi = group.combined_budget_max;
  const budget = lo && hi ? '$' + lo.toLocaleString() + '–$' + hi.toLocaleString() + '/group'
    : hi ? 'Up to $' + hi.toLocaleString() : lo ? 'From $' + lo.toLocaleString() : null;
  void perPerson;
  const beds = group.desired_bedroom_count ? group.desired_bedroom_count + 'BR target' : null;
  const hoods = (group.preferred_neighborhoods || []).filter(Boolean);
  const area = hoods.length ? hoods.slice(0, 3).join(' · ') : group.city || null;
  const moveIn = fmtDate(group.move_in_date);
  const deadline = g.acceptance_deadline ?? g.expires_at ?? null;

  const people: PiInvitePerson[] = members
    .filter((m) => m.user_id !== user?.id)
    .map((m) => ({
      id: m.id,
      name: m.name || 'Member',
      initials: safeInitials(m.name),
      meta: m.joined_at ? 'Joined ' + (fmtDate(m.joined_at) || '') : null,
      status: m.status === 'joined' ? 'accepted' : m.status === 'declined' ? 'declined' : 'invited',
    }));

  return (
    <PiInviteLayout
      variant={variant}
      title={group.name || ('Pi matched a ' + size + '-person group for you')}
      subtitle={'Based on your budget, move-in timing' + (moveIn ? ' (' + moveIn + ')' : '') + ', and neighborhood overlap.'}
      hoursLeft={hoursUntil(deadline)}
      compatibility={typeof g.compatibility_score === 'number' ? g.compatibility_score : null}
      chips={[budget, beds, area]}
      people={people}
      state={state as any}
      busy={busy}
      onAccept={onAccept}
      onDecline={onDecline}
      onOpenGroup={() => go('WebMyGroup', { groupId })}
      onBackToGroups={() => go('WebGroups')}
      testID="pi-invite"
    />
  );
}
