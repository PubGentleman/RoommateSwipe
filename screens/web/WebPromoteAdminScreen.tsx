import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  getGroup, getGroupMembers, promoteMember, leaveGroup,
  getGroupLikers, adminLikeBack, dismissGroupLiker,
} from '../../services/groupService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import type { GroupMember } from '../../types/models';
import { B5Page, B5TwoCol } from '../../components/groups/batch5/Batch5Page';
import { b5MoveIn, b5Initials } from '../../components/groups/batch5/groupSummary';
import {
  B5, B5Avatar, B5Badge, B5Button, B5ButtonRow, B5Card, B5Divider, B5Flex, B5H2, B5MemberRow, B5Muted, B5RowBetween, B5RowStart, B5Strong, useB5Desktop,
} from '../../components/groups/batch5/Batch5UI';

type Liker = {
  likeId: string;
  userId: string;
  name: string;
  adminLikedBack: boolean;
  meta: string | null;
};

function fmtBudget(n?: number | null) {
  return typeof n === 'number' ? '$' + n.toLocaleString() + ' budget' : null;
}

/** R19 — Interested users & promote admin (Batch 5). */
export default function WebPromoteAdminScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const desktop = useB5Desktop();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [groupName, setGroupName] = useState<string>(route?.params?.group || 'this group');
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [openSpots, setOpenSpots] = useState<number | null>(null);
  const [likers, setLikers] = useState<Liker[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actingOn, setActingOn] = useState<string | null>(null);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!groupId) { setErr('No group selected'); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [g, ms, likes] = await Promise.all([
        getGroup(groupId).catch(() => null),
        getGroupMembers(groupId),
        getGroupLikers(groupId).catch(() => []),
      ]);
      if (g?.name) setGroupName(g.name);
      const max = Number((g as any)?.max_members) || 0;
      const count = (ms || []).length;
      setOpenSpots(max ? Math.max(0, max - count) : null);
      const me = (ms || []).find((m: GroupMember) => m.userId === user?.id);
      setIsAdmin(!!me && (me.role === 'admin' || me.role === 'creator' || (g as any)?.created_by === user?.id));
      const others = (ms || []).filter((m: GroupMember) => m.userId !== user?.id);
      setMembers(others);
      if (others.length > 0) setSelected((cur) => cur || others[0].userId);

      const ids = (likes || []).map((l: any) => l.userId).filter(Boolean);
      let extra = new Map<string, any>();
      if (ids.length) {
        const { data } = await supabase
          .from('profiles')
          .select('user_id, budget_max, preferred_neighborhoods, move_in_date')
          .in('user_id', ids);
        extra = new Map((data || []).map((p: any) => [p.user_id, p]));
      }
      setLikers((likes || []).map((l: any) => {
        const p = extra.get(l.userId) || {};
        const hoods = Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods.filter(Boolean) : [];
        const meta = [fmtBudget(p.budget_max), hoods[0] || null, b5MoveIn(p.move_in_date)].filter(Boolean).join(' · ') || null;
        return { likeId: l.likeId, userId: l.userId, name: l.name, adminLikedBack: !!l.adminLikedBack, meta };
      }));
    } catch (e: any) {
      setErr(e?.message || 'Could not load group members');
    } finally {
      setLoading(false);
    }
  }, [groupId, user?.id]);

  useEffect(() => { load(); }, [load]);

  const approve = async (l: Liker) => {
    if (!groupId || actingOn) return;
    setActingOn(l.userId);
    try {
      await adminLikeBack(groupId, l.userId);
      notify(l.name + ' will be notified they can now request to join.');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not approve');
    } finally {
      setActingOn(null);
    }
  };

  const decline = async (l: Liker) => {
    if (!groupId || actingOn) return;
    setActingOn(l.userId);
    try {
      await dismissGroupLiker(groupId, l.userId);
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not decline');
    } finally {
      setActingOn(null);
    }
  };

  const confirm = async () => {
    if (!groupId || !user?.id) return;
    if (members.length > 0 && !selected) return;
    setSubmitting(true);
    try {
      if (members.length > 0 && selected) {
        await promoteMember(user.id, groupId, selected);
      }
      await leaveGroup(user.id, groupId);
      notify(members.length === 0
        ? 'You left the group — it has been deleted'
        : 'Admin promoted — you have left the group');
      back();
    } catch (e: any) {
      notify(e?.message || 'Could not complete the action');
    } finally {
      setSubmitting(false);
    }
  };

  const interested = (
    <B5Card testID="interested-users">
      <B5RowBetween>
        <B5H2>{'Interested users (' + likers.length + ')'}</B5H2>
        {openSpots != null ? <B5Badge label={openSpots + (openSpots === 1 ? ' spot open' : ' spots open')} tone="coral" /> : null}
      </B5RowBetween>
      {likers.length === 0 ? (
        <B5Muted>No one has shown interest in this group yet.</B5Muted>
      ) : likers.map((l, i) => (
        <View key={l.likeId || l.userId} style={{ gap: 10 }}>
          <B5MemberRow last>
            <B5RowStart style={{ flex: 1, minWidth: 0 }}>
              <B5Avatar initials={safeInitials(l.name)} tone={(i % 3) as any} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                  <B5Strong numberOfLines={1}>{l.name}</B5Strong>
                  {l.adminLikedBack ? <B5Badge label="Mutual" tone="ok" style={{ minHeight: 24 }} /> : null}
                </View>
                {l.meta ? <B5Muted>{l.meta}</B5Muted> : null}
              </View>
            </B5RowStart>
          </B5MemberRow>
          <B5ButtonRow>
            <B5Flex><B5Button label={actingOn === l.userId ? 'Working…' : 'Approve'} onPress={() => approve(l)} disabled={!!actingOn} full /></B5Flex>
            <B5Flex><B5Button label="Decline" variant="outline" onPress={() => decline(l)} disabled={!!actingOn} full /></B5Flex>
          </B5ButtonRow>
          {i < likers.length - 1 ? <B5Divider /> : null}
        </View>
      ))}
    </B5Card>
  );

  const promote = (
    <B5Card testID="promote-admin">
      <B5H2>Promote a new admin</B5H2>
      <B5Muted>{'Before you leave ' + groupName + ', choose a member to manage invites and settings.'}</B5Muted>
      {!user?.id ? (
        <B5Muted>Sign in to manage this group.</B5Muted>
      ) : members.length === 0 ? (
        <B5Muted>You're the only member. Leaving will delete the group.</B5Muted>
      ) : members.map((m, i) => {
        const name = displayNameOf(m.user, 'Member');
        const isSel = selected === m.userId;
        const since = b5MoveIn(m.joinedAt);
        return (
          <Pressable
            key={m.id || m.userId}
            onPress={() => setSelected(m.userId)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={'Select ' + name}
            style={{ minHeight: 44 }}
          >
            <B5MemberRow last={i === members.length - 1}>
              <B5RowStart style={{ flex: 1, minWidth: 0 }}>
                <B5Avatar initials={b5Initials(name)} tone={(i % 3) as any} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <B5Strong numberOfLines={1}>{name}</B5Strong>
                  {since ? <B5Muted>{'Member since ' + since}</B5Muted> : null}
                </View>
              </B5RowStart>
              {isSel ? <B5Badge label="Selected" tone="tint" /> : null}
            </B5MemberRow>
          </Pressable>
        );
      })}
      {user?.id ? (
        <B5Button
          label={submitting ? 'Working…' : members.length === 0 ? 'Leave & Delete Group' : 'Promote & leave group'}
          variant="danger"
          full
          disabled={submitting || (members.length > 0 && !selected)}
          onPress={confirm}
          testID="promote-and-leave"
        />
      ) : null}
    </B5Card>
  );

  return (
    <B5Page subTitle="Requests & admin" desktopTitle="Join requests & admin transfer" testID="requests-admin">
      {loading ? (
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
      ) : err ? (
        <B5Card style={{ alignItems: 'center' }}>
          <B5Muted>{err}</B5Muted>
          {groupId ? <B5Button label="Try again" variant="outline" onPress={load} /> : null}
        </B5Card>
      ) : desktop ? (
        <B5TwoCol left={interested} right={isAdmin ? promote : <View />} />
      ) : (
        <View style={{ gap: 14 }}>
          {interested}
          {isAdmin ? promote : null}
        </View>
      )}
    </B5Page>
  );
}
