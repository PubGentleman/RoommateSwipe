import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage, Card } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyReferralCode, getReferralLink, trackLinkShare, getMyReferrals } from '../../services/referralService';
import { getGroup, getInviteCode } from '../../services/groupService';
import { displayNameOf } from '../../utils/displayName';
import { cleanRouteId, groupInviteUrl } from '../../utils/groupAdmin';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).clipboard) {
      await (navigator as any).clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  return false;
}

export default function WebInviteRoommatesScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = cleanRouteId(route.params?.groupId);

  const [link, setLink] = useState('');
  const [groupName, setGroupName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLinkNote(null);
    try {
      if (groupId) {
        // fixes-1215b: a group invite shows the GROUP link (/groups/accept?code=…), never the personal referral link
        // (the old code checked a stale `link` and always replaced it with the referral link).
        let inviteErr: string | null = null;
        const [grp, code] = await Promise.all([
          getGroup(groupId).catch(() => null),
          getInviteCode(groupId).catch((e: any) => { inviteErr = e?.message || null; return null; }),
        ]);
        setGroupName((grp as any)?.name || null);
        if (code) {
          const origin = (typeof window !== 'undefined' && window.location?.origin) || null;
          setLink(groupInviteUrl(origin, code));
        } else {
          setLink('');
          setLinkNote(inviteErr && /admin/i.test(inviteErr)
            ? 'Only the group admin can share the invite link. Ask your admin to send it to the people you want to add.'
            : (inviteErr || 'Could not get the group invite link. Please try again.'));
        }
        return;
      }
      const code = await getMyReferralCode(user.id);
      setLink(getReferralLink(code));
      const refs = await getMyReferrals(user.id).catch(() => []);
      setReferrals(refs || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load invite link');
    } finally {
      setLoading(false);
    }
  }, [user?.id, groupId]);

  useEffect(() => { load(); }, [load]);

  const onCopy = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    notify(ok ? 'Link copied' : 'Copy failed — link is shown below');
    if (user && ok && !groupId) trackLinkShare(user.id, 'copy').catch(() => null);
  };

  const onShare = async () => {
    if (!link) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).share) {
      try {
        await (navigator as any).share({ title: 'Join me on Rhome', text: 'Find roommates with me on Rhome', url: link });
        if (user && !groupId) trackLinkShare(user.id, 'native').catch(() => null);
        return;
      } catch { /* fall back to copy */ }
    }
    onCopy();
  };

  const completed = referrals.filter((r: any) => r.status === 'subscribed' || r.status === 'onboarded').length;
  const total = referrals.length;
  const pct = total ? Math.round((completed / total) * 100) : 0;

  return (
    <WebPage>
      <View style={s.layout}>
        <Pressable onPress={back}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
            <Feather name="arrow-left" size={14} color={C.ink2} />
            <Text style={s.back}>Back</Text>
          </View>
        </Pressable>
        <Text style={s.pageTitle}>{groupId ? 'Invite to group' : 'Invite roommates'}</Text>

        <Card style={s.introCard}>
          <View style={[s.introIconWrap, { backgroundColor: 'rgba(255,107,107,0.10)' }]}>
            <Feather name="link" size={26} color={C.primary} />
          </View>
          <Text style={s.introTitle}>{groupId ? `Add roommates to ${groupName || 'your group'}` : 'Invite friends to Rhome'}</Text>
          <Text style={s.introText}>
            {groupId
              ? "Share this link — anyone who joins will land in your group instantly."
              : "Share your link. You earn credits when friends sign up and complete their profile."}
          </Text>
        </Card>

        {loading ? (
          <View style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            <View style={s.linkBox}>
              <Text style={s.linkText} numberOfLines={1} testID="invite-link-text">{link || '—'}</Text>
            </View>
            {linkNote ? <Text style={[s.introText, { marginBottom: 12 }]} testID="invite-link-note">{linkNote}</Text> : null}

            {link ? <View style={s.actionRow}>
              <Pressable onPress={onShare} style={[s.shareBtn, { backgroundColor: C.primary }]}>
                <Feather name="share-2" size={14} color="#fff" />
                <Text style={s.shareText}>Share link</Text>
              </Pressable>
              <Pressable onPress={onCopy} style={[s.copyBtn, { borderColor: C.line, backgroundColor: C.bg }]}>
                <Feather name="copy" size={14} color={C.ink2} />
                <Text style={s.copyText}>Copy</Text>
              </Pressable>
            </View> : null}

            {!groupId && total > 0 ? (
              <>
                <View style={s.progressRow}>
                  <View style={[s.progressBg, { backgroundColor: C.bg2 }]}>
                    <View style={{ width: `${pct}%`, height: '100%', borderRadius: 4, backgroundColor: C.primary }} />
                  </View>
                  <Text style={s.progressText}>{completed}/{total} completed</Text>
                </View>

                {referrals.slice(0, 8).map((r: any) => (
                  <Card key={r.id} style={{ padding: 14, marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={s.refDot}>
                        <Feather name={r.status === 'subscribed' ? 'check' : r.status === 'onboarded' ? 'check' : 'user'} size={14} color={r.status === 'pending' ? C.ink3 : '#22C55E'} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.refName}>{displayNameOf(r.referred, '') || r.referred_email || 'Pending invite'}</Text>
                        <Text style={s.refStatus}>{r.status === 'subscribed' ? 'Subscribed' : r.status === 'onboarded' ? 'Onboarded' : 'Pending'}</Text>
                      </View>
                    </View>
                  </Card>
                ))}
              </>
            ) : null}
          </>
        )}
      </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 560, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: C.ink2, fontSize: 14 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 20 },

  introCard: { alignItems: 'center', padding: 24, marginBottom: 16 },
  introIconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  introTitle: { fontSize: 17, fontWeight: '800', color: C.ink, marginBottom: 6, textAlign: 'center' },
  introText: { fontSize: 13, color: C.ink2, lineHeight: 19, textAlign: 'center' },

  linkBox: { padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: C.bg, marginBottom: 10 },
  linkText: { fontSize: 13, color: C.ink, fontWeight: '600' },

  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  shareBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10 },
  shareText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 },
  copyText: { fontSize: 13, color: C.ink2, fontWeight: '700' },

  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  progressBg: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  progressText: { fontSize: 13, fontWeight: '700', color: C.ink2 },

  refDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  refName: { fontSize: 14, fontWeight: '700', color: C.ink },
  refStatus: { fontSize: 12, color: C.ink3, marginTop: 2 },
});
