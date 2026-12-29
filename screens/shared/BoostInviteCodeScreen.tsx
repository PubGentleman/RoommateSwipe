/** CTO-66: late invite-code entry, "Add invite code" (spec 5.5). Route /profile/invite-code. Shared by web and native. */
import React, { useState } from 'react';
import { View, Text, TextInput, ScrollView, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useReferralsOverview } from '../../hooks/useProfileBoost';
import {
  formatEtWeekdayTime, getReferrerPreview, normalizeInviteCodeInput, submitInviteCode, type ReferralClaimStatus,
} from '../../services/profileBoostGrantsService';
import { CODE_COPY } from '../../constants/boostDraftStrings';
import { BBtn, Card, Check, BODY, BODY_600, DISPLAY, T, useBoostLayout } from '../../components/boost/BoostKit';

type Msg = { tone: 'ok' | 'err'; text: string } | null;

export default function BoostInviteCodeScreen() {
  const navigation = useNavigation<any>();
  const { overview, refresh } = useReferralsOverview();
  const { desktop } = useBoostLayout();
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState(false);

  const ended = !!overview?.available && !overview.canEnterCodeLate && !overview.invitedByLinked && !linked;
  const already = !!overview?.invitedByLinked && !linked;

  const onBlur = async () => {
    if (!value.trim() || ended) return;
    const code = normalizeInviteCodeInput(value);
    if (!code) { setMsg({ tone: 'err', text: CODE_COPY.lateInvalid }); return; }
    const p = await getReferrerPreview(code);
    setMsg(p ? { tone: 'ok', text: CODE_COPY.lateValid } : { tone: 'err', text: CODE_COPY.lateInvalid });
  };

  const submit = async () => {
    setBusy(true);
    const r: ReferralClaimStatus = await submitInviteCode(value, true);
    setBusy(false);
    if (r === 'linked') { setLinked(true); setMsg({ tone: 'ok', text: CODE_COPY.lateLinked }); await refresh(); return; }
    if (r === 'self') setMsg({ tone: 'err', text: CODE_COPY.own });
    else if (r === 'already_linked') setMsg({ tone: 'err', text: CODE_COPY.lateAlready });
    else if (r === 'expired') { setMsg({ tone: 'err', text: CODE_COPY.lateEnded }); await refresh(); }
    else setMsg({ tone: 'err', text: CODE_COPY.lateInvalid });
  };

  const disabled = ended || already || linked;
  const border = msg?.tone === 'err' ? T.link : msg?.tone === 'ok' ? T.ink : 'rgba(17,17,17,0.18)';
  return (
    <ScrollView style={{ flex: 1, backgroundColor: T.canvas }} contentContainerStyle={{ padding: 16, paddingBottom: 80, width: '100%', maxWidth: desktop ? 760 : undefined, alignSelf: 'center' }} testID="late-invite-code">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => { try { navigation.goBack(); } catch { /* */ } }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="arrow-left" size={22} color={T.ink} />
        </Pressable>
        <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 22, color: T.ink }]}>{CODE_COPY.lateTitle}</Text>
      </View>
      <Card>
        <Text style={[BODY_600, { fontSize: 14, color: T.ink, marginBottom: 6 }]}>{CODE_COPY.lateLabel}</Text>
        <View>
          <TextInput
            testID="late-invite-code-input"
            value={value}
            editable={!disabled}
            onChangeText={(t) => { setValue(t.toUpperCase()); setMsg(null); }}
            onBlur={() => { void onBlur(); }}
            placeholder="Invite code"
            placeholderTextColor={T.sub}
            autoCapitalize="characters"
            autoCorrect={false}
            accessibilityLabel={CODE_COPY.lateLabel}
            style={[BODY, { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: border, paddingHorizontal: 14, fontSize: 16, color: disabled ? T.sub : T.ink, backgroundColor: disabled ? T.canvas : T.card }]}
          />
          {msg?.tone === 'ok' ? <View style={{ position: 'absolute', right: 14, top: 16 }}><Check size={16} /></View> : null}
        </View>
        {already ? <Text style={[BODY, err]}>{CODE_COPY.lateAlready}</Text> : null}
        {ended ? <Text style={[BODY, err]}>{CODE_COPY.lateEnded}</Text> : null}
        {msg ? (
          <Text accessibilityLiveRegion="polite" style={[BODY, msg.tone === 'ok' ? ok : err]}>{msg.tone === 'ok' ? '✓ ' : ''}{msg.text}</Text>
        ) : null}
        {!ended && overview?.lateEntryUntil ? (
          <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 10 }]}>{CODE_COPY.lateDeadline(formatEtWeekdayTime(overview.lateEntryUntil))}</Text>
        ) : null}
        <BBtn
          label={ended ? CODE_COPY.lateEndedButton : CODE_COPY.lateButton}
          kind={disabled || !value.trim() ? 'disabled' : 'coral'}
          disabled={busy}
          onPress={submit}
          style={{ marginTop: 16 }}
          testID="late-invite-code-submit"
        />
        <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 12 }]}>{CODE_COPY.lateNote}</Text>
      </Card>
    </ScrollView>
  );
}

const err = { fontSize: 14, lineHeight: 20, color: T.link, marginTop: 6 };
const ok = { fontSize: 14, lineHeight: 20, color: T.ink, marginTop: 6 };
void Platform;
