import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { voteOnReplacement } from '../../services/piAutoMatchService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { B5Page } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Avatar, B5Badge, B5Button, B5ButtonRow, B5Card, B5Chips, B5Flex, B5H2, B5Muted, B5RowBetween, B5RowStart, B5Strong,
} from '../../components/groups/batch5/Batch5UI';
import { b5MoveIn } from '../../components/groups/batch5/groupSummary';

type Candidate = {
  memberId: string;
  userId: string;
  name: string;
  compatibility: number | null;
  moveIn: string | null;
  budget: number | null;
  neighborhoods: string[];
  approvalCount: number;
  hasVoted: boolean;
  myVote?: 'approve' | 'pass';
};

function hoursUntil(v?: string | null): number | null {
  if (!v) return null;
  const t = new Date(v).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (t - Date.now()) / 3600000);
}

function countdownLabel(h: number) {
  if (h <= 0) return 'Expired';
  if (h < 1) return 'Under 1h left';
  return Math.round(h) + 'h left';
}

/** R18 — Pi replacement vote (Batch 5). Same pi_auto_groups read and voteOnReplacement call as native. */
export default function WebPiReplacementVoteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [loading, setLoading] = useState(true);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [deadline, setDeadline] = useState<string | null>(null);
  const [voterCount, setVoterCount] = useState(0);
  const [votingId, setVotingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!groupId || !user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data: group } = await supabase
        .from('pi_auto_groups')
        .select('*, pi_auto_group_members(*)')
        .eq('id', groupId)
        .maybeSingle();
      if (!group) { setCandidates([]); return; }
      setDeadline((group as any).acceptance_deadline || null);
      const members: any[] = (group as any).pi_auto_group_members || [];
      const voters = members.filter((m) => !m.is_replacement && m.status !== 'declined' && m.status !== 'left');
      setVoterCount(voters.length);
      const replacements = members.filter((m) => m.is_replacement && m.status === 'pending');
      if (!replacements.length) { setCandidates([]); return; }
      const ids = replacements.map((r) => r.user_id);
      const [{ data: people }, { data: budgets }] = await Promise.all([
        supabase.from('users').select('id, first_name, display_name, preferred_neighborhoods').in('id', ids),
        supabase.from('profiles').select('user_id, budget_max, move_in_date').in('user_id', ids),
      ]);
      const budgetById = new Map((budgets || []).map((b: any) => [b.user_id, b]));
      const profileMap = new Map((people || []).map((p: any) => [p.id, p]));
      setCandidates(replacements.map((rep) => {
        const profile: any = profileMap.get(rep.user_id) || {};
        const bud: any = budgetById.get(rep.user_id) || {};
        const approvedBy: string[] = rep.replacement_approved_by || [];
        const passedBy: string[] = rep.replacement_passed_by || [];
        const score = rep.compatibility_with_group ?? rep.compatibility_score;
        const hoods = profile.preferred_neighborhoods;
        return {
          memberId: rep.id,
          userId: rep.user_id,
          name: profile.first_name || displayNameOf(profile, 'Unknown'),
          compatibility: typeof score === 'number' ? score : null,
          moveIn: b5MoveIn(bud.move_in_date),
          budget: typeof bud.budget_max === 'number' ? bud.budget_max : null,
          neighborhoods: Array.isArray(hoods) ? hoods.filter(Boolean) : [],
          approvalCount: approvedBy.length,
          hasVoted: approvedBy.includes(user.id) || passedBy.includes(user.id),
          myVote: approvedBy.includes(user.id) ? 'approve' : passedBy.includes(user.id) ? 'pass' : undefined,
        };
      }));
    } catch {
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  }, [groupId, user?.id]);

  useEffect(() => { load(); }, [load]);

  const goGroups = () => { try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ } };

  const handleVote = async (memberId: string, vote: 'approve' | 'pass') => {
    if (!groupId || !user?.id) return;
    setVotingId(memberId);
    try {
      const result: any = await voteOnReplacement(user.id, groupId, memberId, vote);
      if (result?.result === 'approved') notify('Replacement approved');
      else if (result?.result === 'rejected') notify('Replacement passed');
      else if (result?.result === 'dissolved') notify('The group was dissolved');
      else notify('Your vote was saved');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not save your vote');
    } finally {
      setVotingId(null);
    }
  };

  if (loading) {
    return (
      <B5Page subTitle="Replacement vote" desktopTitle="Replacement vote">
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
      </B5Page>
    );
  }

  if (!candidates.length) {
    return (
      <B5Page subTitle="Replacement vote" desktopTitle="Replacement vote" testID="pi-vote-empty">
        <B5Card style={{ alignItems: 'center', padding: 32, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <B5Muted style={{ textAlign: 'center' }}>There are no active replacement votes for this group right now.</B5Muted>
          <B5Button label="Back to Groups" variant="outline" onPress={goGroups} />
        </B5Card>
      </B5Page>
    );
  }

  const hours = hoursUntil(deadline);
  const urgent = hours != null && hours < 12;

  return (
    <B5Page subTitle="Replacement vote" desktopTitle="Replacement vote" testID="pi-replacement-vote">
      <View style={{ gap: 14, width: '100%', maxWidth: 720 }}>
        {candidates.map((c) => {
          const needed = voterCount || 0;
          const meta = [
            c.compatibility != null ? Math.round(c.compatibility) + '% group compatibility' : null,
            c.moveIn ? c.moveIn + ' move-in' : null,
          ].filter(Boolean).join(' · ');
          const chips = [
            c.budget != null ? '$' + c.budget.toLocaleString() + '/mo budget' : null,
            c.neighborhoods.length ? c.neighborhoods.slice(0, 3).join(' · ') : null,
          ].filter(Boolean) as string[];
          return (
            <View key={c.memberId} style={{ gap: 14 }}>
              <B5Card>
                <B5RowBetween>
                  <B5Badge label="✦ Pi Replacement Vote" tone="coral" />
                  {hours != null ? (
                    <B5Badge
                      label={countdownLabel(hours)}
                      tone="neutral"
                      style={urgent ? { backgroundColor: B5.coralTint, borderColor: B5.bannerLine } : undefined}
                      textStyle={urgent ? { color: B5.link } : undefined}
                    />
                  ) : null}
                </B5RowBetween>
                <B5H2>Vote on a replacement roommate</B5H2>
                <B5Muted>{'A member left your Pi group. Majority approval adds ' + c.name + ' to the group.'}</B5Muted>
                <B5RowBetween style={{ backgroundColor: B5.bg, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12 }}>
                  <B5Strong>Current votes</B5Strong>
                  <B5Badge label={c.approvalCount + ' of ' + needed + ' approved'} tone="ok" />
                </B5RowBetween>
              </B5Card>

              <View style={{ backgroundColor: B5.card, borderRadius: 16, borderWidth: 1, borderColor: B5.line, overflow: 'hidden' }} testID={'replacement-' + c.memberId}>
                <View style={{ padding: 16, gap: 12 }}>
                  <B5RowStart>
                    <B5Avatar initials={safeInitials(c.name)} tone={2} size={52} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <B5H2>{c.name}</B5H2>
                      {meta ? <B5Muted>{meta}</B5Muted> : null}
                    </View>
                  </B5RowStart>
                  {chips.length ? (
                    <B5Chips>{chips.map((ch) => <B5Badge key={ch} label={ch} tone="neutral" />)}</B5Chips>
                  ) : null}
                  <B5ButtonRow style={{ marginTop: 4 }}>
                    <B5Flex>
                      <B5Button
                        label={c.myVote === 'approve' ? 'Approved' : 'Approve'}
                        onPress={() => handleVote(c.memberId, 'approve')}
                        disabled={c.hasVoted || votingId === c.memberId}
                        full
                        testID="replacement-approve"
                      />
                    </B5Flex>
                    <B5Flex>
                      <B5Button
                        label={c.myVote === 'pass' ? 'Passed' : 'Pass'}
                        variant="outline"
                        onPress={() => handleVote(c.memberId, 'pass')}
                        disabled={c.hasVoted || votingId === c.memberId}
                        full
                        testID="replacement-pass"
                      />
                    </B5Flex>
                  </B5ButtonRow>
                </View>
                <Pressable
                  onPress={() => { try { navigation.navigate('WebRoommateDetail' as any, { userId: c.userId }); } catch { /* no-op */ } }}
                  accessibilityRole="button"
                  accessibilityLabel={'View full profile of ' + c.name}
                  style={{ minHeight: 44, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: B5.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <B5Strong style={{ color: B5.link, fontSize: 14 }}>View full profile</B5Strong>
                  <B5Strong style={{ color: B5.link }}>›</B5Strong>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
    </B5Page>
  );
}
