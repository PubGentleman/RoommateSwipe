import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { Badge, Btn, Card, H3, Small, Sub } from './_shell';
import { describeError, useAdminCtx } from './AdminGate';
import { listProductConfigs, updateProductConfig } from '../../../services/adminConsoleService';
import {
  AdminProductConfig, PRODUCT_CATEGORY_LABELS, ProductChangePlan, buildPricesFromDrafts, centsToDollarInput,
  countEnabledProducts, formatCentsUsd, planProductChange, summarizePrices, validateChangeReason,
} from '../../../utils/adminProductConfig';

// Direction A tokens: #111111 ink, palette.coral coral, 1px hairlines, no shadows.
import { palette } from '../../../constants/tokens';
import { OfferBillingLaunchCard } from '../../../components/offerLinks/OfferBillingLaunch';
const D = {
  ink: '#111111',
  ink2: '#3D3D3D',
  ink3: '#6B6B6B',
  coral: palette.coral,
  coralTint: '#FFE9E6',
  coralText: palette.coralText,
  rule: '#E3E3E0',
  surface: '#FFFFFF',
  bg2: '#F6F6F4',
  offBg: '#F1F1EF',
  onBg: '#E6F6EE',
  onFg: '#146C43',
  danger: '#B42318',
  dangerBg: '#FDECEA',
  warnBg: '#FFF6E5',
  warnFg: '#8A4B00',
};

const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString() : 'never');

function StatusBadge({ on }: { on: boolean }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: on ? D.onFg : D.rule, backgroundColor: on ? D.onBg : D.offBg }}>
      <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: on ? D.onFg : D.ink2 }}>{on ? 'ON' : 'OFF'}</Text>
    </View>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: D.rule, backgroundColor: D.surface }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: D.ink3 }}>{children}</Text>
    </View>
  );
}

type Pending = { product: AdminProductConfig; plan: ProductChangePlan };

export default function AdminProductsPricingTab() {
  const { canMutate, mfaEnrolled, write, role } = useAdminCtx();
  const canEdit = canMutate('flag.write');
  const [rows, setRows] = useState<AdminProductConfig[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [confirmedEnable, setConfirmedEnable] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const r = await listProductConfigs();
      const list = r?.rows ?? [];
      setRows(list);
      setDrafts(Object.fromEntries(list.map((p) => [p.key, Object.fromEntries(p.prices.map((t) => [t.id, centsToDollarInput(t.price_cents)]))])));
      setLoaded(true);
    } catch (e) { setErr(describeError(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const enabledCount = useMemo(() => countEnabledProducts(rows), [rows]);

  const askToggle = (p: AdminProductConfig) => {
    const plan = planProductChange(p, { toggleTo: !p.is_enabled });
    if (!plan.ok) { setErr(plan.error); return; }
    setErr(null); setMsg(null); setReason(''); setConfirmedEnable(false);
    setPending({ product: p, plan: plan.plan });
  };

  const askPriceSave = (p: AdminProductConfig) => {
    const built = buildPricesFromDrafts(p.prices, drafts[p.key] ?? {});
    if (!built.ok) { setErr(built.error); return; }
    const plan = planProductChange(p, { priceDrafts: drafts[p.key] ?? {} });
    if (!plan.ok) { setErr(plan.error); return; }
    setErr(null); setMsg(null); setReason(''); setConfirmedEnable(false);
    setPending({ product: p, plan: plan.plan });
  };

  const confirm = async () => {
    if (!pending) return;
    const vr = validateChangeReason(reason);
    if (!vr.ok) { setErr(vr.error); return; }
    if (pending.plan.enabling && !confirmedEnable) {
      setErr('Tick the confirmation box before turning a paid feature ON.'); return;
    }
    setErr(null);
    try {
      await write(() => updateProductConfig({
        key: pending.product.key,
        isEnabled: pending.plan.nextEnabled,
        prices: pending.plan.nextPrices,
        reason: vr.reason,
        confirmEnable: pending.plan.enabling && confirmedEnable,
      }));
      setMsg('Saved ' + pending.product.label + ' (audited).');
      setPending(null); setReason(''); setConfirmedEnable(false);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const pricesDirty = (p: AdminProductConfig) =>
    p.prices.some((t) => (drafts[p.key]?.[t.id] ?? centsToDollarInput(t.price_cents)) !== centsToDollarInput(t.price_cents));

  return (
    <View style={{ gap: 16 }}>
      <View style={{ borderWidth: 1, borderColor: D.ink, backgroundColor: D.surface, padding: 16, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: D.ink }}>Products & Pricing</Text>
          <StatusBadge on={enabledCount > 0} />
        </View>
        <Text style={{ fontSize: 13, color: D.ink2 }}>
          {loaded
            ? enabledCount === 0
              ? 'All paid products are OFF, matching the free NYC beta.'
              : enabledCount + ' paid product(s) are ON. The free beta expects every paid product OFF.'
            : 'Loading product catalog…'}
        </Text>
        <Small>
          {canEdit
            ? 'Only Master Admins can change products. Every change needs a reason and is written to the audit log. Turning a paid feature ON needs an extra confirmation.'
            : 'View-only. Only Master Admins can change products or prices.'}
        </Small>
      </View>

      {role === 'super_admin' ? <OfferBillingLaunchCard write={write} /> : null}

      {!mfaEnrolled && canEdit ? (
        <View style={{ borderWidth: 1, borderColor: 'rgba(198,47,40,0.25)', backgroundColor: '#FFF1EF', padding: 12 }}>
          <Text style={{ color: '#111111', fontWeight: '700', fontSize: 13 }}>
            Enroll MFA on your Master Admin account before changing monetization in production.
          </Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Btn label="Refresh" size="sm" variant="outline" onPress={load} disabled={busy} />
      </View>
      {err ? <Text style={{ color: D.danger, fontSize: 13, fontWeight: '600' }}>{err}</Text> : null}
      {msg ? <Text style={{ color: D.onFg, fontSize: 13, fontWeight: '700' }}>{msg}</Text> : null}

      {pending ? (
        <View style={{ borderWidth: 1, borderColor: pending.plan.enabling ? D.coral : D.ink, backgroundColor: D.surface, padding: 16, gap: 10 }}>
          <H3>Confirm change: {pending.product.label}</H3>
          {pending.plan.nextEnabled !== null ? (
            <Text style={{ color: D.ink, fontSize: 14 }}>
              Status: {pending.product.is_enabled ? 'ON' : 'OFF'} → {pending.plan.nextEnabled ? 'ON' : 'OFF'}
            </Text>
          ) : null}
          {pending.plan.nextPrices ? (
            <View style={{ gap: 2 }}>
              {pending.plan.nextPrices.map((t) => {
                const before = pending.product.prices.find((b) => b.id === t.id);
                return (
                  <Text key={t.id} style={{ color: D.ink, fontSize: 13 }}>
                    {t.label}: {before ? formatCentsUsd(before.price_cents) : '—'} → {formatCentsUsd(t.price_cents)}
                  </Text>
                );
              })}
            </View>
          ) : null}
          {pending.plan.enabling ? (
            <View style={{ gap: 6, borderWidth: 1, borderColor: D.coral, backgroundColor: D.coralTint, padding: 10 }}>
              <Text style={{ color: D.coralText, fontWeight: '700', fontSize: 13 }}>
                This turns a paid feature ON. During the free NYC beta every paid product should stay OFF.
              </Text>
              <Btn
                label={confirmedEnable ? '☑ I understand, turn it ON' : '☐ I understand, turn it ON'}
                size="sm"
                variant="outline"
                onPress={() => setConfirmedEnable((c) => !c)}
              />
            </View>
          ) : null}
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Reason for change (required, logged to audit log)"
            placeholderTextColor={D.ink3}
            style={{ borderWidth: 1, borderColor: D.rule, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: D.ink, backgroundColor: D.surface }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Confirm & save" size="sm" variant={pending.plan.enabling ? 'danger' : 'primary'} onPress={confirm} disabled={pending.plan.enabling && !confirmedEnable} />
            <Btn label="Cancel" size="sm" variant="outline" onPress={() => { setPending(null); setErr(null); }} />
          </View>
        </View>
      ) : null}

      {loaded && rows.length === 0 ? (
        <Card><Sub>No products configured yet. Apply the Phase 2 migration to seed the catalog.</Sub></Card>
      ) : null}

      {rows.map((p) => (
        <View key={p.key} style={{ borderWidth: 1, borderColor: D.rule, backgroundColor: D.surface, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ gap: 4, flex: 1, minWidth: 220 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: D.ink }}>{p.label}</Text>
                <StatusBadge on={p.is_enabled} />
                <Tag>{PRODUCT_CATEGORY_LABELS[p.category] ?? p.category}</Tag>
              </View>
              {p.description ? <Text style={{ fontSize: 13, color: D.ink3 }}>{p.description}</Text> : null}
              <Text style={{ fontSize: 13, color: D.ink2, fontWeight: '600' }}>
                Price: {summarizePrices(p)}
                {p.included_super_interests !== null && p.included_super_interests !== undefined
                  ? '  ·  Includes ' + p.included_super_interests + ' Super messages/mo'
                  : ''}
              </Text>
            </View>
            {canEdit ? (
              <Btn
                label={p.is_enabled ? 'Turn OFF' : 'Turn ON'}
                size="sm"
                variant={p.is_enabled ? 'outline' : 'primary'}
                onPress={() => askToggle(p)}
                disabled={!!pending}
              />
            ) : null}
          </View>

          {p.prices.length > 0 ? (
            <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: D.rule, paddingTop: 10 }}>
              {p.prices.map((t) => (
                <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ width: 170, fontSize: 13, color: D.ink2 }}>{t.label}</Text>
                  <Text style={{ fontSize: 13, color: D.ink3 }}>$</Text>
                  <TextInput
                    value={drafts[p.key]?.[t.id] ?? ''}
                    editable={canEdit}
                    keyboardType="decimal-pad"
                    onChangeText={(v) => setDrafts((d) => ({ ...d, [p.key]: { ...(d[p.key] ?? {}), [t.id]: v } }))}
                    style={{ width: 100, borderWidth: 1, borderColor: D.rule, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: D.ink, backgroundColor: canEdit ? D.surface : D.bg2 }}
                  />
                  {p.billing_period === 'month' ? <Text style={{ fontSize: 13, color: D.ink3 }}>/mo</Text> : null}
                </View>
              ))}
              {canEdit ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn label="Save prices" size="sm" variant="outline" onPress={() => askPriceSave(p)} disabled={!pricesDirty(p) || !!pending} />
                  {pricesDirty(p) ? (
                    <Btn
                      label="Reset"
                      size="sm"
                      variant="ghost"
                      onPress={() => setDrafts((d) => ({ ...d, [p.key]: Object.fromEntries(p.prices.map((t) => [t.id, centsToDollarInput(t.price_cents)])) }))}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}

          <Text style={{ fontSize: 12, color: D.ink3 }}>
            Last updated {fmt(p.updated_at)}{p.updated_by_email ? ' by ' + p.updated_by_email : p.updated_by ? '' : ' (seeded default)'}
          </Text>
        </View>
      ))}
      <Badge variant="neutral">Prices are stored in whole cents. Checkout still uses its own price settings until it is wired to this catalog.</Badge>
    </View>
  );
}
