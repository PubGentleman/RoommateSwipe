/**
 * CTO-66: "Invite code (optional)" field for signup (spec 5.4). Validates on blur against get_referrer_preview.
 * An invalid optional code never blocks "Create account".
 */
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PENDING_REFERRAL_KEY } from '../../utils/referralLink';
import { getReferrerPreview, normalizeInviteCodeInput, savePendingReferralCode } from '../../services/profileBoostGrantsService';
import { CODE_COPY } from '../../constants/boostDraftStrings';
import { Check, BODY, BODY_600, T } from './BoostKit';

export type InviteCodeState = 'empty' | 'checking' | 'valid' | 'invalid';

export function InviteCodeField({ initial, onState }: { initial?: string | null; onState?: (s: InviteCodeState) => void }) {
  const [value, setValue] = useState('');
  const [state, setState] = useState<InviteCodeState>('empty');

  const check = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setState('empty');
      try { await AsyncStorage.removeItem(PENDING_REFERRAL_KEY); } catch { /* ignore */ }
      return;
    }
    const code = normalizeInviteCodeInput(trimmed);
    if (!code) { setState('invalid'); return; }
    setState('checking');
    const preview = await getReferrerPreview(code);
    if (preview) {
      setState('valid');
      await savePendingReferralCode(code, 'code_signup');
    } else {
      setState('invalid');
    }
  };

  useEffect(() => {
    (async () => {
      let pre = initial || '';
      if (!pre) { try { pre = (await AsyncStorage.getItem(PENDING_REFERRAL_KEY)) || ''; } catch { pre = ''; } }
      if (pre) { setValue(pre.toUpperCase()); void check(pre); }
    })();
  }, [initial]);

  useEffect(() => { onState?.(state); }, [state]);

  const border = state === 'invalid' ? T.link : state === 'valid' ? T.ink : 'rgba(17,17,17,0.18)';
  return (
    <View style={{ marginTop: 14 }} testID="signup-invite-code">
      <Text style={[BODY_600, { fontSize: 14, color: T.ink, marginBottom: 6 }]}>{CODE_COPY.signupLabel}</Text>
      <View>
        <TextInput
          testID="signup-invite-code-input"
          value={value}
          onChangeText={(t) => { setValue(t.toUpperCase()); if (state !== 'empty') setState('empty'); }}
          onBlur={() => { void check(value); }}
          placeholder={CODE_COPY.signupPlaceholder}
          placeholderTextColor={T.sub}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel={CODE_COPY.signupLabel}
          style={[BODY, { height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: border, paddingHorizontal: 14, fontSize: 16, color: T.ink, backgroundColor: T.card }]}
        />
        {state === 'checking' ? <ActivityIndicator style={{ position: 'absolute', right: 14, top: 14 }} color={T.sub} /> : null}
        {state === 'valid' ? <View style={{ position: 'absolute', right: 14, top: 16 }}><Check size={16} /></View> : null}
      </View>
      {state === 'valid' ? (
        <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.ink, marginTop: 6 }]}>✓ {CODE_COPY.signupValid}</Text>
      ) : state === 'invalid' ? (
        <Text accessibilityLiveRegion="polite" style={[BODY, { fontSize: 14, lineHeight: 20, color: T.link, marginTop: 6 }]}>{CODE_COPY.signupInvalid}</Text>
      ) : null}
    </View>
  );
}
