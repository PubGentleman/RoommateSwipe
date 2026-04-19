import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { C, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { copyToClipboard, notify, openUrl } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getMyReferralCode,
  getReferralLink,
  getReferralStats,
  trackLinkShare,
  type ReferralStats,
} from '../../services/referralService';

export default function WebInviteFriendsScreen() {
  const { user } = useAuth();
  const [code, setCode] = useState<string>('');
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [c, st] = await Promise.all([
        getMyReferralCode(user.id),
        getReferralStats(user.id),
      ]);
      setCode(c || '');
      setStats(st);
    } catch (e: any) {
      setErr(e?.message || 'Could not load your referral details');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const link = code ? getReferralLink(code) : '';

  const onCopyCode = async () => {
    if (!code) return;
    const ok = await copyToClipboard(code);
    notify(ok ? 'Code copied to clipboard' : 'Copy failed');
  };

  const onShareLink = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    notify(ok ? 'Invite link copied' : 'Copy failed');
    if (user?.id) { try { await trackLinkShare(user.id, 'link'); } catch { /* no-op */ } }
  };

  const onChannel = async (method: 'email' | 'sms' | 'whatsapp' | 'instagram') => {
    if (!link) return;
    const msg = encodeURIComponent(`Join me on Rhome — find roommates and listings: ${link}`);
    let url = '';
    if (method === 'email') url = `mailto:?subject=Join%20me%20on%20Rhome&body=${msg}`;
    else if (method === 'sms') url = `sms:?body=${msg}`;
    else if (method === 'whatsapp') url = `https://wa.me/?text=${msg}`;
    else if (method === 'instagram') {
      const ok = await copyToClipboard(link);
      notify(ok ? 'Link copied — paste in Instagram' : 'Copy failed');
      if (user?.id) { try { await trackLinkShare(user.id, 'instagram'); } catch { /* no-op */ } }
      return;
    }
    if (url) openUrl(url);
    if (user?.id) { try { await trackLinkShare(user.id, method); } catch { /* no-op */ } }
  };

  if (!user) {
    return (
      <WebPage>
        <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
          <H2>Invite friends, earn credits</H2>
          <Sub>Sign in to get your personal invite code and start earning rewards.</Sub>
        </ScrollView>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <H2>Invite friends, earn credits</H2>
        <Sub>Get rewarded for every friend who joins and completes their profile</Sub>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : err ? (
          <Card style={{ marginTop: 20, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Try again" variant="outline" size="sm" onPress={load} />
            </View>
          </Card>
        ) : (
          <>
            <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 28, ...(({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #E6FAF8)' } as any)) }}>
              <Text style={{ fontSize: 14, color: C.ink2 }}>Your invite code</Text>
              <Text style={{ fontSize: 32, fontWeight: '900', color: C.primary, letterSpacing: 2, marginTop: 8 }}>
                {code || '—'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                <Button label="Copy code" variant="outline" onPress={onCopyCode} disabled={!code} />
                <Button label="Share link" onPress={onShareLink} disabled={!link} />
              </View>
            </Card>

            <H3 style={{ marginTop: 24 }}>Quick share</H3>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              {([
                { key: 'email', label: 'Email' },
                { key: 'sms', label: 'SMS' },
                { key: 'whatsapp', label: 'WhatsApp' },
                { key: 'instagram', label: 'Instagram' },
              ] as const).map((s) => (
                <Pressable
                  key={s.key}
                  onPress={() => onChannel(s.key)}
                  disabled={!link}
                  style={{ paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: C.line, borderRadius: 999, backgroundColor: C.bg, opacity: link ? 1 : 0.5 }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>{s.label}</Text>
                </Pressable>
              ))}
            </View>

            <Card style={{ marginTop: 24 }}>
              <H3>Your rewards</H3>
              <View style={{ flexDirection: 'row', gap: 16, marginTop: 12 }}>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink }}>{stats?.signedUp ?? 0}</Text>
                  <Text style={{ fontSize: 12, color: C.ink3 }}>Friends joined</Text>
                </View>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={{ fontSize: 28, fontWeight: '900', color: C.success }}>${stats?.totalCreditsEarned ?? 0}</Text>
                  <Text style={{ fontSize: 12, color: C.ink3 }}>Credits earned</Text>
                </View>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={{ fontSize: 28, fontWeight: '900', color: C.warning }}>
                    {Math.max(0, (stats?.totalInvited ?? 0) - (stats?.signedUp ?? 0))}
                  </Text>
                  <Text style={{ fontSize: 12, color: C.ink3 }}>Pending</Text>
                </View>
              </View>
              {stats?.nextMilestone ? (
                <View style={{ marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.line }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>Next reward: {stats.nextMilestone.description}</Text>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: C.bg2, marginTop: 8, overflow: 'hidden' }}>
                    <View style={{
                      height: '100%',
                      width: `${Math.min(100, Math.round((stats.nextMilestone.progress / Math.max(1, stats.nextMilestone.target)) * 100))}%`,
                      backgroundColor: C.primary,
                    }} />
                  </View>
                  <Text style={{ fontSize: 11, color: C.ink3, marginTop: 6 }}>
                    {stats.nextMilestone.progress} / {stats.nextMilestone.target}
                  </Text>
                </View>
              ) : null}
            </Card>
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}
