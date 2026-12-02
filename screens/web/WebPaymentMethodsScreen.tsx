import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getSubscription } from '../../services/subscriptionService';
import { openBillingPortal } from '../../services/billingPortalService';

export default function WebPaymentMethodsScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [linked, setLinked] = useState(false);
  const [opening, setOpening] = useState(false);

  // Cards live in Stripe, not in our database (the old card/customer-id columns on users never existed).
  // Whether a billing account exists is read from the user's own subscription row.
  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const sub: any = await getSubscription(user.id);
      setLinked(!!sub && !!sub.plan && sub.plan !== 'basic' && sub.plan !== 'free');
    } catch (e: any) {
      notify(e?.message || 'Could not load billing details');
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const openPortal = async () => {
    if (opening) return;
    setOpening(true);
    try { await openBillingPortal(); } catch (e: any) { notify(e?.message || 'Could not open the billing portal'); }
    setOpening(false);
  };

  if (!user) {
    return (
      <WebPage>
        <View style={{ padding: 40, alignItems: 'center' }}>
          <H2>Sign in to manage payment methods</H2>
          <View style={{ marginTop: 16 }}>
            <Button label="Sign in" onPress={() => nav.navigate('Login' as any)} />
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
            <Badge variant={linked ? 'success' : 'default'}>{linked ? 'Stripe linked' : 'No Stripe account yet'}</Badge>
          </View>

          <View style={{ padding: 24, alignItems: 'center', gap: 8, backgroundColor: C.bg2, borderRadius: 12 }}>
            <Feather name="credit-card" size={32} color={C.ink4} />
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.ink }}>Cards are managed in Stripe</Text>
            <Sub style={{ textAlign: 'center' }}>Open the secure Stripe portal to add, replace or remove a card and to see your invoices.</Sub>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            <Button label={opening ? 'Opening...' : 'Open Stripe billing portal'} icon="credit-card" onPress={openPortal} />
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
