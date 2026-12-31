import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { A, Badge, Btn, Card, H3, Small, StatBox, Sub } from './_shell';
import { describeError, useAdminCtx } from './AdminGate';
import { AdminMetrics, ComplianceQueue, SystemHealth, getAdminMetrics, getComplianceQueue, getSystemHealth } from '../../../services/adminConsoleService';
import type { AdminTabKey } from '../../../utils/adminPermissions';
import { useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { OFFER_COPY } from '../../../constants/offerLinksCopy';

export default function AdminOverviewTab({ onNavigate }: { onNavigate?: (tab: AdminTabKey) => void }) {
  const { mfaEnrolled, canAccessTab } = useAdminCtx();
  const mobile = useWindowDimensions().width < 1024;
  const [m, setM] = useState<AdminMetrics | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [comp, setComp] = useState<ComplianceQueue | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    const results = await Promise.allSettled([
      getAdminMetrics(),
      getSystemHealth(),
      canAccessTab('audit') ? getComplianceQueue() : Promise.resolve(null),
    ]);
    if (results[0].status === 'fulfilled') setM(results[0].value);
    else setErr(describeError(results[0].reason));
    if (results[1].status === 'fulfilled') setHealth(results[1].value);
    if (results[2].status === 'fulfilled' && results[2].value) setComp(results[2].value);
  }, [canAccessTab]);

  useEffect(() => { load(); }, [load]);

  const n = (v?: number) => (v === undefined || v === null ? '…' : String(v));
  const row = (items: [string, number | undefined][]) => (
    <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
      {items.map(([label, v]) => (
        <View key={label} style={{ flexBasis: 170, flexGrow: 1 }}>
          <StatBox value={n(v)} label={label} />
        </View>
      ))}
    </View>
  );

  const urgentItems: { label: string; variant: 'danger' | 'warning' | 'info'; tab?: AdminTabKey }[] = [];
  if (!mfaEnrolled) urgentItems.push({ label: 'MFA not enrolled on your account', variant: 'warning' });
  if ((m?.urgent_tickets ?? 0) > 0) urgentItems.push({ label: `${m?.urgent_tickets} urgent ticket(s)`, variant: 'danger', tab: 'inbox' });
  if ((health?.open_tickets_gt_48h ?? 0) > 0) urgentItems.push({ label: `${health?.open_tickets_gt_48h} ticket(s) > 48h`, variant: 'danger', tab: 'inbox' });
  if ((m?.pending_reports ?? 0) > 0) urgentItems.push({ label: `${m?.pending_reports} pending report(s)`, variant: 'danger', tab: 'moderation' });
  if ((m?.flagged_deposit_listings ?? 0) > 0) urgentItems.push({ label: `${m?.flagged_deposit_listings} listing(s) deposit > 1 mo`, variant: 'warning', tab: 'listings' });
  if ((m?.pending_photo_moderation ?? 0) > 0) urgentItems.push({ label: `${m?.pending_photo_moderation} photo(s) to review`, variant: 'info', tab: 'moderation' });

  const healthTile = (label: string, value: string | number, bad: boolean) => (
    <View key={label} style={{ flexBasis: 165, flexGrow: 1, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: bad ? A.danger : A.line, backgroundColor: bad ? A.dangerLight : A.bg2 }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: bad ? A.danger : A.ink }}>{value}</Text>
      <Small style={{ marginTop: 4 }}>{label}</Small>
    </View>
  );

  return (
    <View style={{ gap: 16 }}>
      {mobile && canAccessTab('offers') && onNavigate ? (
        <View style={{ gap: 8 }}>
          <H3>{OFFER_COPY.quickActions}</H3>
          <Pressable accessibilityRole="button" testID="admin-quick-offer-links" onPress={() => onNavigate('offers')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 52, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,.08)' }}>
            <Feather name="gift" size={20} color="#111111" />
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: '#111111' }}>{OFFER_COPY.adminEntry}</Text>
            <Feather name="chevron-right" size={16} color="#5F6368" />
          </Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <Small>{m ? `Computed ${new Date(m.computed_at).toLocaleString()} · "today" starts at midnight New York time` : 'Loading overview…'}</Small>
        <Btn label="Refresh" size="sm" variant="outline" onPress={load} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}

      {urgentItems.length > 0 ? (
        <Card style={{ padding: 16, gap: 10, borderColor: A.warning }}>
          <H3>Needs attention</H3>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {urgentItems.map((it) => (
              <Pressable key={it.label} onPress={() => it.tab && onNavigate?.(it.tab)}>
                <Badge variant={it.variant}>{it.label}</Badge>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      <Card style={{ padding: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <H3>System health (24h)</H3>
          <Badge variant={(health?.failed_exports_24h ?? 0) > 0 || (health?.stuck_unconfirmed_signups_gt_1h ?? 0) > 0 ? 'warning' : 'success'}>
            {(health?.failed_exports_24h ?? 0) > 0 || (health?.stuck_unconfirmed_signups_gt_1h ?? 0) > 0 ? 'CHECK' : 'NOMINAL'}
          </Badge>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {healthTile('Unconfirmed signups >1h', health?.stuck_unconfirmed_signups_gt_1h ?? '…', (health?.stuck_unconfirmed_signups_gt_1h ?? 0) > 0)}
          {healthTile('Failed exports (24h)', health?.failed_exports_24h ?? '…', (health?.failed_exports_24h ?? 0) > 0)}
          {healthTile('Reports open >48h', health?.pending_reports_gt_48h ?? '…', (health?.pending_reports_gt_48h ?? 0) > 0)}
          {healthTile('Tickets open >48h', health?.open_tickets_gt_48h ?? '…', (health?.open_tickets_gt_48h ?? 0) > 0)}
          {healthTile('Pending email replies', health?.pending_email_replies ?? '…', (health?.pending_email_replies ?? 0) > 0)}
        </View>
        <Small>
          Last purge run: {health?.last_purge_run_at ? new Date(health.last_purge_run_at).toLocaleString() : 'Not reported (cron view unavailable or not yet run)'}
        </Small>
      </Card>

      {row([['SIGNUPS TODAY', m?.signups_today], ['LAST 7 DAYS', m?.signups_7d], ['LAST 30 DAYS', m?.signups_30d], ['ALL SIGNUPS', m?.signups_total]])}
      {row([['ACTIVE USERS (7D)', m?.active_users_7d], ['ACTIVE LISTINGS', m?.active_listings], ['PAUSED LISTINGS', m?.paused_listings], ['OPEN TICKETS', m?.open_tickets]])}
      {row([['VERIFIED RENTERS (ID)', m?.verified_renters_identity], ['VERIFIED RENTERS (ID + SELFIE)', m?.verified_renters_full], ['GROUPS CREATED', m?.groups_created], ['MATCHES', m?.matches]])}
      {row([['WAITLIST SIGNUPS', m?.waitlist_total], ['WAITLIST NOT HANDLED', m?.waitlist_open], ['OPEN CONTACT MESSAGES', m?.contact_open], ['RESTRICTED USERS', m?.restricted_users], ['PENDING REPORTS', m?.pending_reports]])}

      {m?.waitlist_by_source && m.waitlist_by_source.length > 0 ? (
        <Card style={{ padding: 18, gap: 10 }}>
          <H3>Waitlist by source</H3>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {m.waitlist_by_source.map((s) => (
              <Badge key={s.source} variant="neutral">{s.source}: {s.count}</Badge>
            ))}
          </View>
        </Card>
      ) : null}

      {comp ? (
        <Card style={{ padding: 18, gap: 10 }}>
          <H3>Compliance & exports (metadata only)</H3>
          <Sub>No archive download URLs are ever exposed in /admin.</Sub>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
            <Badge variant={comp.export_issues.length > 0 ? 'warning' : 'success'}>
              {comp.export_issues.length} pending/failed export(s)
            </Badge>
            <Badge variant={comp.pending_deletions.length > 0 ? 'info' : 'neutral'}>
              {comp.pending_deletions.length} account(s) in 30-day delete window
            </Badge>
          </View>
          {comp.pending_deletions.slice(0, 8).map((d) => (
            <Small key={d.user_id}>
              • {d.full_name || d.user_id} — {Math.ceil(d.days_remaining)} day(s) left before permanent purge
            </Small>
          ))}
        </Card>
      ) : null}
    </View>
  );
}
