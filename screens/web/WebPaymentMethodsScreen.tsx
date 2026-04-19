import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';

type PM = { brand?: string | null; last4?: string | null; exp_month?: number | null; exp_year?: number | null };

export default function WebPaymentMethodsScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stripeId, setStripeId] = useState<string | null>(null);
  const [methods, setMethods] = useState<PM[]>([]);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data } = await supabase
        .from('users')
        .select('stripe_customer_id, payment_methods')
        .eq('id', user.id)
        .maybeSingle();
      setStripeId(data?.stripe_customer_id || null);
      const pm = Array.isArray((data as any)?.payment_methods) ? (data as any).payment_methods : [];
      setMethods(pm);
    } catch (e: any) {
      notify(e?.message || 'Could not load payment methods');
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  if (!user) {
    return (
      <WebPage>
        <View style={{ padding: 40, alignItems: 'center' }}>
          <H2>Sign in to manage payment methods</H2>
          <View style={{ marginTop: 16 }}>
            <Button label="Sign in" onPress={() => nav.navigate('WebLogin' as any)} />
          </View>
        </View>
      </WebPage>
    );
  }

  if (loading) {
    return <WebPage><View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View></WebPage>;
  }

  return (
    <WebPage>
      <View style={{ maxWidth: 880, alignSelf: 'center', width: '100%', padding: 24, gap: 16 }}>
        <H1>Payment methods</H1>
        <Sub>Cards are securely stored by Stripe. Add a card during checkout.</Sub>

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Saved cards</H3>
            <Badge variant={stripeId ? 'success' : 'default'}>{stripeId ? 'Stripe linked' : 'No Stripe account yet'}</Badge>
          </View>

          {methods.length === 0 ? (
            <View style={{ padding: 32, alignItems: 'center', gap: 8, backgroundColor: C.bg2, borderRadius: 12 }}>
              <Feather name="credit-card" size={32} color={C.ink4} />
              <Text style={{ fontSize: 15, fontWeight: '600', color: C.ink }}>No saved cards</Text>
              <Sub style={{ textAlign: 'center' }}>Cards added during a Plus or Pro upgrade will appear here.</Sub>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {methods.map((pm, idx) => (
                <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, gap: 12 }}>
                  <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name="credit-card" size={20} color={C.ink} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink, textTransform: 'capitalize' }}>
                      {pm.brand || 'Card'} •••• {pm.last4 || '----'}
                    </Text>
                    <Sub>Expires {String(pm.exp_month || '').padStart(2, '0')}/{pm.exp_year || ''}</Sub>
                  </View>
                </View>
              ))}
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            <Button label="Add card via upgrade" icon="plus" onPress={() => nav.navigate('WebPlans' as any)} />
            <Button label="Manage subscription" variant="outline" icon="settings" onPress={() => nav.navigate('WebManageSubscription' as any)} />
          </View>
        </Card>

        <Card>
          <H3>Security</H3>
          <Sub style={{ marginTop: 6 }}>
            Rhome never sees or stores raw card numbers. All transactions go through Stripe with PCI-compliant tokenization. To remove a card, contact support or cancel the related subscription.
          </Sub>
        </Card>
      </View>
    </WebPage>
  );
}
