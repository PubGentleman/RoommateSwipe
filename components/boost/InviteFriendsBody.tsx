/**
 * CTO-66: Invite friends (spec 5.1–5.2) with Legal's terms line. Shared by web and native.
 * Sharing is user-initiated only: the share sheet, or copying the link/code. No auto-text or auto-email to contacts.
 */
import React, { useState } from 'react';
import { View, Text, Pressable, Share, Platform, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { useReferralsOverview } from '../../hooks/useProfileBoost';
import { INVITE_COPY, BOOST_COPY } from '../../constants/boostDraftStrings';
import { BBtn, BoltTile, Card, Pill, SectionHead, BODY, BODY_700, DISPLAY, T, useBoostLayout } from './BoostKit';
import { BoostToast } from './BoostConfirmSheet';
import { ReferralCelebration } from './ReferralCelebration';
import { BOOST_ROUTES, goTo } from './boostNav';

export function InviteFriendsBody() {
  const navigation = useNavigation<any>();
  const { overview } = useReferralsOverview();
  const { narrow } = useBoostLayout();
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000); };

  const code = overview?.code || '';
  const link = code ? `https://rhomeapp.io/invite/${code}` : '';
  const friends = overview?.friends ?? [];
  const joined = friends.filter((f) => f.status !== 'pending').length;
  const earned = friends.filter((f) => f.status === 'boost_earned').length;
  const invited = friends.length;

  const copyCode = async () => {
    if (!code) return;
    await Clipboard.setStringAsync(code);
    showToast(INVITE_COPY.codeCopied);
  };
  const shareLink = async () => {
    if (!code) return;
    const message = INVITE_COPY.shareText(code);
    try {
      if (Platform.OS === 'web') {
        const nav: any = typeof navigator !== 'undefined' ? navigator : null;
        if (nav?.share) { await nav.share({ text: message, url: link }); return; }
        await Clipboard.setStringAsync(link);
        showToast(INVITE_COPY.linkCopied);
        return;
      }
      await Share.share({ message });
    } catch { /* user dismissed the share sheet */ }
  };

  return (
    <View testID="invite-friends-boost">
      <Card tint style={{ marginTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <BoltTile size={28} radius={9} bolt={16} />
          <Text style={[BODY_700, { fontSize: 14, color: T.ink }]}>{INVITE_COPY.kicker}</Text>
        </View>
        <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 26, lineHeight: 32, color: T.ink, letterSpacing: -0.5, marginTop: 12 }]}>{INVITE_COPY.headline}</Text>
        <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 6 }]}>{INVITE_COPY.body}</Text>

        <Text style={[BODY_700, lbl]}>{INVITE_COPY.codeLabel}</Text>
        <View style={codeBox}>
          <Text selectable testID="invite-code" style={[DISPLAY, { fontSize: 26, color: T.ink, letterSpacing: 1 }]}>{code || '—'}</Text>
        </View>
        <View style={{ flexDirection: narrow ? 'column' : 'row', gap: 10, marginTop: 10 }}>
          <BBtn label={INVITE_COPY.copyCode} kind="ink" height={44} icon={<Feather name="copy" size={16} color="#FFFFFF" />} onPress={copyCode} style={{ flex: narrow ? undefined : 1 }} testID="invite-copy-code" />
          <BBtn label={INVITE_COPY.shareLink} height={44} icon={<Feather name="share-2" size={16} color={T.ink} />} onPress={shareLink} style={{ flex: narrow ? undefined : 1 }} testID="invite-share-link" />
        </View>
        <Text style={[BODY_700, lbl]}>{INVITE_COPY.linkLabel}</Text>
        <View style={linkRow}>
          <Text selectable numberOfLines={1} style={[BODY, { fontSize: 14, color: T.ink, flex: 1 }]}>{code ? `rhomeapp.io/invite/${code}` : ''}</Text>
        </View>
        <Text testID="invite-terms" style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 10 }]}>{INVITE_COPY.terms}</Text>
      </Card>

      <SectionHead title={INVITE_COPY.progressTitle} />
      <Card>
        <View style={{ flexDirection: 'row' }}>
          {[[invited, INVITE_COPY.invited], [joined, INVITE_COPY.joined], [earned, INVITE_COPY.boostEarned]].map(([n, l]) => (
            <View key={String(l)} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={[DISPLAY, { fontSize: 24, color: T.ink }]}>{n as number}</Text>
              <Text style={[BODY, { fontSize: 14, color: T.sub }]}>{l as string}</Text>
            </View>
          ))}
        </View>
        {friends.length > 0 ? (
          <View style={{ marginTop: 12 }}>
            {friends.map((f, i) => {
              const name = f.firstName || 'Friend';
              return (
                <View key={f.referralId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: T.line }}>
                  {f.avatarUrl ? (
                    <Image source={{ uri: f.avatarUrl }} style={av} />
                  ) : (
                    <View style={[av, { backgroundColor: T.canvas, alignItems: 'center', justifyContent: 'center' }]}>
                      <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{name.charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{name}</Text>
                    <Text style={[BODY, { fontSize: 14, color: T.sub }]}>{f.status === 'boost_earned' ? INVITE_COPY.friendFinished : f.status === 'joined' ? INVITE_COPY.friendJoined : INVITE_COPY.invited}</Text>
                  </View>
                  {f.status === 'boost_earned' ? <Pill label={INVITE_COPY.pillBoost} tone="coral" />
                    : f.status === 'joined' ? <Pill label={INVITE_COPY.joined} />
                    : <Pill label={INVITE_COPY.invited} />}
                </View>
              );
            })}
          </View>
        ) : null}
      </Card>

      <Card style={{ marginTop: 12 }}>
        <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{INVITE_COPY.howTitle}</Text>
        {INVITE_COPY.how.map((h) => (
          <Text key={h} style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 4 }]}>{h}</Text>
        ))}
      </Card>

      {overview?.available && overview.canEnterCodeLate ? (
        <Pressable testID="invite-late-row" accessibilityRole="button" onPress={() => goTo(navigation, BOOST_ROUTES.inviteCode)} style={{ marginTop: 12 }}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{BOOST_COPY.lateRowTitle}</Text>
                <Text style={[BODY, { fontSize: 14, color: T.sub, marginTop: 2 }]}>{BOOST_COPY.lateRowSub}</Text>
              </View>
              <Feather name="chevron-right" size={22} color={T.sub} />
            </View>
          </Card>
        </Pressable>
      ) : null}
      <BoostToast message={toast} />
      <ReferralCelebration toastOnly onToast={showToast} />
    </View>
  );
}

const lbl = { fontSize: 14, color: T.ink, marginTop: 16, marginBottom: 6 };
const codeBox = { borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: 'rgba(17,17,17,0.25)', borderRadius: 14, paddingVertical: 14, alignItems: 'center' as const, backgroundColor: T.card };
const linkRow = { flexDirection: 'row' as const, alignItems: 'center' as const, backgroundColor: T.card, borderRadius: 12, borderWidth: 1, borderColor: T.line, paddingHorizontal: 14, height: 44 };
const av = { width: 40, height: 40, borderRadius: 20 };
