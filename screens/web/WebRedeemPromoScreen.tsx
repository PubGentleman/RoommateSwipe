import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, ActivityIndicator } from 'react-native';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { redeemPromoCode } from '../../services/promoCodeService';
import { supabase } from '../../lib/supabase';

type Redemption = {
  id: string;
  redeemed_at: string;
  promo_codes?: { code: string; duration_months: number } | null;
};

export default function WebRedeemPromoScreen() {
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [history, setHistory] = useState<Redemption[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!user?.id) { setHistory([]); setHistoryError(null); setHistoryLoading(false); return; }
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const { data, error } = await supabase
        .from('promo_code_redemptions')
        .select('id, redeemed_at, promo_codes(code, duration_months)')
        .eq('user_id', user.id)
        .order('redeemed_at', { ascending: false })
        .limit(5);
      if (error) {
        setHistoryError(error.message || 'Could not load redemption history');
        setHistory([]);
      } else {
        setHistory((data as any) || []);
      }
    } catch (e: any) {
      setHistoryError(e?.message || 'Could not load redemption history');
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const apply = async () => {
    const trimmed = code.trim();
    if (!trimmed) return;
    if (!user?.id) {
      setStatus('error');
      setMessage('Sign in to redeem a code.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await redeemPromoCode(trimmed, user.id, user.email || undefined);
      if (result.success) {
        setStatus('success');
        setMessage(result.message);
        setCode('');
        loadHistory();
      } else {
        setStatus('error');
        setMessage(result.message);
      }
    } catch (e: any) {
      setStatus('error');
      setMessage(e?.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <H2>Redeem promo code</H2>
        <Sub>Enter a code to unlock credits or premium access</Sub>

        <Card style={{ marginTop: 20 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2, marginBottom: 8 }}>Promo code</Text>
          <TextInput
            value={code}
            onChangeText={(t) => { setCode(t); setStatus('idle'); setMessage(''); }}
            placeholder="RHOME20"
            placeholderTextColor={C.ink4}
            autoCapitalize="characters"
            editable={!submitting}
            style={s.input}
          />
          {status === 'success' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Badge variant="success">Code applied</Badge>
              <Text style={{ fontSize: 13, color: C.ink2, flex: 1 }}>{message}</Text>
            </View>
          ) : null}
          {status === 'error' ? (
            <Text style={{ fontSize: 13, color: C.error, marginTop: 12 }}>{message}</Text>
          ) : null}
          <Button
            label={submitting ? 'Applying…' : 'Apply code'}
            onPress={apply}
            disabled={submitting || !code.trim()}
            full
            style={{ marginTop: 16 }}
          />
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 }}>Recent redemptions</Text>
          {historyLoading ? (
            <View style={{ paddingVertical: 16, alignItems: 'center' }}>
              <ActivityIndicator color={C.primary} />
            </View>
          ) : historyError ? (
            <Text style={{ fontSize: 13, color: C.error }}>{historyError}</Text>
          ) : history.length === 0 ? (
            <Text style={{ fontSize: 13, color: C.ink3 }}>
              {user?.id ? 'No codes redeemed yet.' : 'Sign in to see your redemption history.'}
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {history.map((r) => {
                const promo = r.promo_codes;
                const valueLabel = promo?.duration_months
                  ? `${promo.duration_months} mo premium`
                  : 'Redeemed';
                const codeLabel = promo?.code || 'PROMO';
                const when = formatWhen(r.redeemed_at);
                return (
                  <View key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
                    <View>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{codeLabel}</Text>
                      <Text style={{ fontSize: 11, color: C.ink3 }}>{when}</Text>
                    </View>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.success }}>{valueLabel}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function formatWhen(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const s = StyleSheet.create({
  input: {
    height: 52, paddingHorizontal: 14, borderRadius: 10,
    borderWidth: 1.5, borderColor: C.line, backgroundColor: C.bg,
    fontSize: 18, fontWeight: '700', color: C.ink, letterSpacing: 2,
    ...(({ outlineStyle: 'none' } as any)),
  },
});
