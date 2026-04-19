import React, { useEffect, useState, useCallback } from 'react';
import { View, Pressable } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small, Btn, Badge, Input, StatBox } from './_shell';
import {
  getPromotions, createPromotion, getPromotionCodes, createSinglePromoCode,
  generateBulkCodes, togglePromotionActive,
} from '../../../services/promoCodeService';
import { useAuth } from '../../../contexts/AuthContext';

export default function WebAdminPromotionsScreen() {
  const { user } = useAuth();
  const [promos, setPromos] = useState<any[]>([]);
  const [activePromo, setActivePromo] = useState<any | null>(null);
  const [codes, setCodes] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [months, setMonths] = useState('1');
  const [singleCode, setSingleCode] = useState('');
  const [bulkPrefix, setBulkPrefix] = useState('RHOME');
  const [bulkCount, setBulkCount] = useState('10');
  const [loading, setLoading] = useState(false);

  const loadPromos = useCallback(async () => {
    setLoading(true);
    try { setPromos((await getPromotions()) || []); } catch { setPromos([]); }
    setLoading(false);
  }, []);

  const loadCodes = useCallback(async (promoId: string) => {
    try { setCodes((await getPromotionCodes(promoId)) || []); } catch { setCodes([]); }
  }, []);

  useEffect(() => { loadPromos(); }, [loadPromos]);
  useEffect(() => { if (activePromo) loadCodes(activePromo.id); }, [activePromo, loadCodes]);

  const onCreatePromo = async () => {
    if (!name.trim() || !user?.id) { alert('Name required'); return; }
    try {
      await createPromotion({
        name: name.trim(),
        duration_months: parseInt(months, 10) || 1,
        created_by: user.id,
      });
      setName(''); setMonths('1');
      await loadPromos();
    } catch (e: any) { alert(e?.message); }
  };

  const onCreateCode = async () => {
    if (!activePromo || !singleCode.trim()) return;
    try {
      await createSinglePromoCode({
        code: singleCode.trim(),
        promotion_id: activePromo.id,
        duration_months: activePromo.duration_months || 1,
        max_uses: 1,
      });
      setSingleCode('');
      await loadCodes(activePromo.id);
    } catch (e: any) { alert(e?.message); }
  };

  const onBulk = async () => {
    if (!activePromo) return;
    const n = parseInt(bulkCount, 10) || 0;
    if (!n) return;
    try {
      await generateBulkCodes({
        promotion_id: activePromo.id,
        count: n,
        prefix: bulkPrefix.trim().toUpperCase(),
        duration_months: activePromo.duration_months || 1,
      });
      await loadCodes(activePromo.id);
    } catch (e: any) { alert(e?.message); }
  };

  const onToggleActive = async (p: any) => {
    try { await togglePromotionActive(p.id, !p.is_active); await loadPromos(); }
    catch (e: any) { alert(e?.message); }
  };

  return (
    <AdminShell activeKey="WebAdminPromotions">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View>
          <H1>Promotions</H1>
          <Sub style={{ marginTop: 6 }}>Promo codes, bulk generation, redemption tracking</Sub>
        </View>

        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          <StatBox value={String(promos.length)} label="PROMOTIONS" />
          <StatBox value={String(codes.length)} label="CODES (CURRENT)" color="#7C3AED" />
          <StatBox value={String(codes.filter((c: any) => (c.current_uses || 0) > 0).length)} label="REDEEMED" color={A.success} />
        </View>

        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          <Card style={{ flex: 1, minWidth: 320, gap: 12 }}>
            <H3>Create promotion</H3>
            <Input value={name} onChangeText={setName} placeholder="Promotion name (e.g. Spring 2026)" />
            <View>
              <Small style={{ marginBottom: 4 }}>DURATION (MONTHS)</Small>
              <Input value={months} onChangeText={setMonths} placeholder="1" />
            </View>
            <Btn label="Create" feather="plus" onPress={onCreatePromo} />
          </Card>

          <Card style={{ flex: 2, minWidth: 480, padding: 0 }}>
            <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: A.lineLight }}>
              <H3>All promotions</H3>
            </View>
            {loading ? <View style={{ padding: 20 }}><Sub>Loading…</Sub></View> :
              promos.length === 0 ? <View style={{ padding: 20 }}><Sub>No promotions yet.</Sub></View> :
              promos.map((p: any) => (
                <View key={p.id} style={{
                  paddingHorizontal: 20, paddingVertical: 14,
                  backgroundColor: activePromo?.id === p.id ? A.purpleLight : 'transparent',
                  borderTopWidth: 1, borderTopColor: A.lineLight,
                  flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                }}>
                  <Pressable onPress={() => setActivePromo(p)} style={{ flex: 1 }}>
                    <Sub style={{ color: A.ink, fontWeight: '600' }}>{p.name}</Sub>
                    <Small style={{ marginTop: 2 }}>
                      {p.duration_months || 1} mo · {p.total_codes || 0} codes · {p.redeemed_count || 0} redeemed
                    </Small>
                  </Pressable>
                  <Badge variant={p.is_active ? 'success' : 'neutral'}>{p.is_active ? 'ACTIVE' : 'INACTIVE'}</Badge>
                  <Btn label={p.is_active ? 'Disable' : 'Enable'} variant="outline" size="sm" onPress={() => onToggleActive(p)} />
                </View>
              ))}
          </Card>
        </View>

        {activePromo ? (
          <Card style={{ gap: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <H3>Codes for: {activePromo.name}</H3>
              <Btn label="Close" variant="ghost" size="sm" onPress={() => { setActivePromo(null); setCodes([]); }} />
            </View>

            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Small style={{ marginBottom: 4 }}>SINGLE CODE</Small>
                <Input value={singleCode} onChangeText={setSingleCode} placeholder="WELCOME20" />
              </View>
              <Btn label="Add" feather="plus" onPress={onCreateCode} />
              <View style={{ width: 1, height: 36, backgroundColor: A.line, marginHorizontal: 8 }} />
              <View style={{ flex: 1, minWidth: 120 }}>
                <Small style={{ marginBottom: 4 }}>BULK PREFIX</Small>
                <Input value={bulkPrefix} onChangeText={setBulkPrefix} placeholder="RHOME" />
              </View>
              <View style={{ width: 100 }}>
                <Small style={{ marginBottom: 4 }}>COUNT</Small>
                <Input value={bulkCount} onChangeText={setBulkCount} placeholder="10" />
              </View>
              <Btn label="Generate bulk" variant="outline" feather="zap" onPress={onBulk} />
            </View>

            <View style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, overflow: 'hidden' as any }}>
              <View style={{ flexDirection: 'row', backgroundColor: A.bg2, paddingHorizontal: 16, paddingVertical: 10 }}>
                <Small style={{ flex: 2, fontWeight: '700' }}>CODE</Small>
                <Small style={{ flex: 1, fontWeight: '700' }}>USED</Small>
                <Small style={{ flex: 1, fontWeight: '700' }}>MAX</Small>
                <Small style={{ flex: 2, fontWeight: '700' }}>REDEEMED BY</Small>
              </View>
              {codes.length === 0 ? <View style={{ padding: 16 }}><Sub>No codes yet.</Sub></View> :
                codes.map((c: any) => (
                  <View key={c.id} style={{
                    flexDirection: 'row', alignItems: 'center',
                    paddingHorizontal: 16, paddingVertical: 10,
                    borderTopWidth: 1, borderTopColor: A.lineLight,
                  }}>
                    <Sub style={{ flex: 2, color: A.ink, fontFamily: 'monospace' as any, fontWeight: '700' }}>{c.code}</Sub>
                    <Sub style={{ flex: 1 }}>{c.current_uses || 0}</Sub>
                    <Sub style={{ flex: 1 }}>{c.max_uses || '∞'}</Sub>
                    <Small style={{ flex: 2 }}>{c.redeemed_by_email || '—'}</Small>
                  </View>
                ))}
            </View>
          </Card>
        ) : null}
      </View>
    </AdminShell>
  );
}
