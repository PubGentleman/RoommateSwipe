import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, H3, Small, Sub } from './_shell';
import { describeError, useAdminCtx } from './AdminGate';
import { AdminFlagRow, listFeatureFlags, setFeatureFlag } from '../../../services/adminConsoleService';
import { validateAdminFlagValue } from '../../../supabase/functions/_shared/adminFlags';

const CATEGORY_TITLES: Record<AdminFlagRow['category'], string> = {
  kill_switch: 'Kill switches',
  monetization: 'Monetization gates (kept OFF for free beta)',
  beta_rule: 'Beta rules & guardrails',
  ui_banner: 'Announcement banner',
};

export default function AdminControlsTab() {
  const { canMutate, mfaEnrolled, write } = useAdminCtx();
  const canEdit = canMutate('flag.write');
  const [flags, setFlags] = useState<AdminFlagRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [pending, setPending] = useState<{ flag: AdminFlagRow; nextValue: boolean | number | string } | null>(null);
  const [reason, setReason] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const r = await listFeatureFlags();
      setFlags(r.rows);
      setDrafts(Object.fromEntries(r.rows.map((f) => [f.key, String(f.value ?? '')])));
    } catch (e) { setErr(describeError(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const askChange = (flag: AdminFlagRow, nextValue: boolean | number | string) => {
    const check = validateAdminFlagValue(flag.key, nextValue);
    if (!check.ok) { setErr(check.error); return; }
    setErr(null); setMsg(null); setReason('');
    setPending({ flag, nextValue: check.value });
  };

  const confirmChange = async () => {
    if (!pending) return;
    if (reason.trim().length < 3) { setErr('A reason (at least 3 characters) is required for every flag change.'); return; }
    setErr(null);
    try {
      await write(() => setFeatureFlag(pending.flag.key, pending.nextValue, reason));
      setMsg(`Updated ${pending.flag.label} to ${String(pending.nextValue)} (audited).`);
      setPending(null); setReason('');
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const categories: AdminFlagRow['category'][] = ['kill_switch', 'monetization', 'beta_rule', 'ui_banner'];

  return (
    <View style={{ gap: 16 }}>
      {!mfaEnrolled ? (
        <Card style={{ padding: 14, borderColor: A.warning, backgroundColor: A.warningLight }}>
          <Text style={{ color: '#9C5500', fontWeight: '700', fontSize: 13 }}>
            Enroll MFA on your Master Admin account before flipping live switches or monetization gates in production.
          </Text>
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <Sub>{canEdit ? 'Every change requires a reason and is written to the append-only audit log.' : 'Read-only view of live feature flags.'}</Sub>
        <Btn label="Refresh" size="sm" variant="outline" onPress={load} disabled={busy} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {msg ? <Text style={{ color: '#1B7B4F', fontSize: 13, fontWeight: '600' }}>{msg}</Text> : null}

      {pending ? (
        <Card style={{ gap: 10, borderColor: pending.flag.high_risk ? A.danger : A.info }}>
          <H3>Confirm change: {pending.flag.label}</H3>
          <Sub>{String(pending.flag.value)} → {String(pending.nextValue)}</Sub>
          {pending.flag.high_risk ? <Badge variant="danger">HIGH BLAST RADIUS</Badge> : null}
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Reason for change (required, logged to audit log)"
            placeholderTextColor={A.ink4}
            style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Confirm & save" size="sm" variant={pending.flag.high_risk ? 'danger' : 'primary'} onPress={confirmChange} />
            <Btn label="Cancel" size="sm" variant="outline" onPress={() => setPending(null)} />
          </View>
        </Card>
      ) : null}

      {categories.map((cat) => {
        const group = flags.filter((f) => f.category === cat);
        if (group.length === 0) return null;
        return (
          <Card key={cat} style={{ gap: 12 }}>
            <H3>{CATEGORY_TITLES[cat]}</H3>
            {group.map((f) => (
              <View key={f.key} style={{ borderTopWidth: 1, borderTopColor: A.lineLight, paddingTop: 10, gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <Text style={{ fontWeight: '700', color: A.ink }}>{f.label}</Text>
                      {f.high_risk ? <Badge variant="warning">HIGH RISK</Badge> : null}
                    </View>
                    <Small>{f.description}</Small>
                    <Small>key: {f.key} · updated {new Date(f.updated_at).toLocaleString()}{f.updated_by_email ? ` by ${f.updated_by_email}` : ''}</Small>
                  </View>
                  {f.value_type === 'boolean' ? (
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      <Badge variant={f.value ? 'success' : 'neutral'}>{f.value ? 'ON' : 'OFF'}</Badge>
                      {canEdit ? (
                        <Btn label={f.value ? 'Turn OFF' : 'Turn ON'} size="sm" variant={f.value ? 'outline' : 'primary'} onPress={() => askChange(f, !f.value)} />
                      ) : null}
                    </View>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <TextInput
                        value={drafts[f.key] ?? ''}
                        editable={canEdit}
                        onChangeText={(t) => setDrafts((d) => ({ ...d, [f.key]: t }))}
                        style={{ width: f.value_type === 'integer' ? 90 : 240, borderWidth: 1, borderColor: A.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                      />
                      {canEdit ? (
                        <Btn
                          label="Save"
                          size="sm"
                          variant="outline"
                          onPress={() => askChange(f, f.value_type === 'integer' ? Number(drafts[f.key]) : drafts[f.key])}
                        />
                      ) : null}
                    </View>
                  )}
                </View>
              </View>
            ))}
          </Card>
        );
      })}

      <Card style={{ gap: 8, backgroundColor: A.bg2 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <H3>Phase 2: Pricing catalog (Stripe web + iOS tiers)</H3>
          <Badge variant="neutral">DEFERRED</Badge>
        </View>
        <Sub>
          Dynamic web Stripe pricing and App Store Connect / RevenueCat tier selectors will live here once monetization turns ON (strictly active lineup only — no legacy day-pass or expiring-credit SKUs). No Stripe or Apple writes are wired in Phase 1.
        </Sub>
      </Card>
    </View>
  );
}
