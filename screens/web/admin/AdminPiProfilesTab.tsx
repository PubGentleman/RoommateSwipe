import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, Modal, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PI_PROFILE_LEGAL_STRINGS as S } from '../../../constants/piProfileStrings';
import {
  adminBulkExportPiProfiles,
  adminDownloadPiProfile,
  adminFulfillPiPrivacyRequest,
  adminListPiAuditLog,
  adminListPiPrivacyRequests,
  adminListPiProfiles,
  adminViewPiProfile,
  type AdminPiAuditRow,
  type AdminPiPrivacyRequestRow,
  type AdminPiProfileDetail,
  type AdminPiProfileRow,
} from '../../../services/piProfileService';

type SubTab = 'profiles' | 'bulk' | 'audit' | 'privacy_requests';
type AiFilter = 'all' | 'allowed' | 'not_allowed' | 'not_asked';
type AuditActionFilter = 'all' | 'viewed' | 'downloaded' | 'exported' | 'deleted';

const D3 = {
  card: '#FFFFFF',
  canvas: '#F2F3F5',
  hairline: '#E4E6EB',
  ink: '#111111',
  secondary: '#4A4F55',
  coral: '#FF5A4A',
  error: '#C62F28',
  disabledBg: '#E5E7EB',
  disabledInk: '#4B5563',
} as const;

const MIN_REASON = 10;
const MAX_REASON = 500;

function formatEt(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso)) + ' ET';
  } catch {
    return iso;
  }
}

function triggerBrowserDownload(filename: string, content: string, mime = 'text/markdown;charset=utf-8') {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function AiStatusBadge({ allowed }: { allowed: boolean | null }) {
  if (allowed === true) {
    return <View style={[st.badge, st.badgeAllowed]}><Text style={st.badgeText}>Allowed</Text></View>;
  }
  if (allowed === false) {
    return <View style={[st.badge, st.badgeNotAllowed]}><Text style={st.badgeText}>Not allowed</Text></View>;
  }
  return <View style={[st.badge, st.badgeNotAsked]}><Text style={[st.badgeText, { color: D3.secondary }]}>Not asked</Text></View>;
}

export default function AdminPiProfilesTab() {
  const [subTab, setSubTab] = useState<SubTab>('profiles');
  const [query, setQuery] = useState('');
  const [aiFilter, setAiFilter] = useState<AiFilter>('all');
  const [profiles, setProfiles] = useState<AdminPiProfileRow[]>([]);
  const [totalProfiles, setTotalProfiles] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Profile detail view
  const [selected, setSelected] = useState<AdminPiProfileDetail | null>(null);
  const [openSections, setOpenSections] = useState<Record<number, boolean>>({ 0: true, 1: true });

  // Download reason modal
  const [dlTarget, setDlTarget] = useState<{ userId: string; label: string } | null>(null);
  const [dlReason, setDlReason] = useState('');
  const [dlBusy, setDlBusy] = useState(false);
  const [dlMsg, setDlMsg] = useState('');

  // Bulk export state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [basis, setBasis] = useState<'signup' | 'last_updated'>('signup');
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [bulkReason, setBulkReason] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ fileName?: string; count: number; signedUrl: string | null } | null>(null);
  const [bulkErr, setBulkErr] = useState('');

  // Audit log state
  const [auditQuery, setAuditQuery] = useState('');
  const [auditAction, setAuditAction] = useState<AuditActionFilter>('all');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditRows, setAuditRows] = useState<AdminPiAuditRow[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);

  // Privacy requests (45-day SLA) state
  const [privRows, setPrivRows] = useState<AdminPiPrivacyRequestRow[]>([]);
  const [privOverdue, setPrivOverdue] = useState(0);
  const [privDueSoon, setPrivDueSoon] = useState(0);
  const [fulfillTarget, setFulfillTarget] = useState<AdminPiPrivacyRequestRow | null>(null);
  const [fulfillReason, setFulfillReason] = useState('');

  const loadProfiles = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await adminListPiProfiles({ query: query.trim() || undefined, limit: 25, offset });
      setProfiles(res.rows);
      setTotalProfiles(res.total);
    } catch (e: any) {
      setError(e?.message || 'Failed to load Pi profiles.');
    } finally {
      setLoading(false);
    }
  }, [query, offset]);

  const loadAudit = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await adminListPiAuditLog({
        query: auditQuery.trim() || undefined,
        action: auditAction,
        from: auditFrom.trim() || undefined,
        to: auditTo.trim() || undefined,
        limit: 25,
        offset: auditOffset,
      });
      setAuditRows(res.rows);
      setAuditTotal(res.total);
    } catch (e: any) {
      setError(e?.message || 'Failed to load audit log.');
    } finally {
      setLoading(false);
    }
  }, [auditQuery, auditAction, auditFrom, auditTo, auditOffset]);

  const loadPrivacyRequests = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await adminListPiPrivacyRequests({ status: 'all', limit: 25, offset: 0 });
      setPrivRows(res.rows);
      setPrivOverdue(res.overdue_count);
      setPrivDueSoon(res.due_soon_count);
    } catch (e: any) {
      setError(e?.message || 'Failed to load privacy requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'profiles' && !selected) void loadProfiles();
    if (subTab === 'audit') void loadAudit();
    if (subTab === 'privacy_requests') void loadPrivacyRequests();
  }, [subTab, selected, loadProfiles, loadAudit, loadPrivacyRequests]);

  const openProfile = async (userId: string) => {
    setLoading(true); setError('');
    try {
      const detail = await adminViewPiProfile(userId, 'Admin opened Pi profile view');
      setSelected(detail);
      setOpenSections({ 0: true, 1: true });
    } catch (e: any) {
      setError(e?.message || 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  };

  const runDownload = async () => {
    if (!dlTarget) return;
    const trimmed = dlReason.trim();
    if (trimmed.length < MIN_REASON || trimmed.length > MAX_REASON) return;
    setDlBusy(true); setDlMsg('');
    try {
      const res = await adminDownloadPiProfile(dlTarget.userId, 'markdown', trimmed);
      triggerBrowserDownload('pi-profile-' + dlTarget.userId + '.md', res.document_md);
      setDlMsg('Downloaded pi-profile-' + dlTarget.userId + '.md. ' + S.admin_download_retention_line);
      setDlTarget(null);
      setDlReason('');
    } catch (e: any) {
      setDlMsg(e?.message || 'Download failed.');
    } finally {
      setDlBusy(false);
    }
  };

  const runBulkExport = async () => {
    const trimmed = bulkReason.trim();
    if (trimmed.length < MIN_REASON || trimmed.length > MAX_REASON) return;
    setBulkBusy(true); setBulkErr(''); setBulkResult(null);
    try {
      const res = await adminBulkExportPiProfiles({ from: fromDate, to: toDate, basis, reason: trimmed });
      setBulkResult({ fileName: res.fileName, count: res.count, signedUrl: res.signedUrl });
    } catch (e: any) {
      setBulkErr(e?.message || 'Bulk export failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const runFulfill = async () => {
    if (!fulfillTarget) return;
    const trimmed = fulfillReason.trim();
    if (trimmed.length < MIN_REASON) return;
    setLoading(true);
    try {
      await adminFulfillPiPrivacyRequest(fulfillTarget.ticket_id, trimmed, trimmed);
      setFulfillTarget(null);
      setFulfillReason('');
      await loadPrivacyRequests();
    } catch (e: any) {
      setError(e?.message || 'Could not fulfill privacy request.');
    } finally {
      setLoading(false);
    }
  };

  const filteredProfiles = profiles.filter((r) => {
    if (aiFilter === 'allowed') return r.pi_ai_summary_allowed === true;
    if (aiFilter === 'not_allowed') return r.pi_ai_summary_allowed === false;
    if (aiFilter === 'not_asked') return r.pi_ai_summary_allowed === null;
    return true;
  });

  const dlReasonLen = dlReason.trim().length;
  const bulkReasonLen = bulkReason.trim().length;
  const fulfillReasonLen = fulfillReason.trim().length;

  return (
    <View style={st.wrap} testID="admin-pi-profiles-tab">
      {/* Sub-tabs: Profiles · Bulk export · Audit log · Privacy requests */}
      <View style={st.subTabBar}>
        {([
          ['profiles', 'Profiles'],
          ['bulk', 'Bulk export'],
          ['audit', 'Audit log'],
          ['privacy_requests', 'Privacy requests' + (privOverdue > 0 ? ' (' + privOverdue + ' overdue)' : '')],
        ] as [SubTab, string][]).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => { setSelected(null); setSubTab(k); }}
            style={[st.subTabBtn, subTab === k ? st.subTabActive : null]}
            testID={'admin-pi-subtab-' + k}
          >
            <Text style={[st.subTabText, subTab === k ? st.subTabTextActive : null]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {error ? <Text style={st.err} accessibilityRole="alert">{error}</Text> : null}
      {dlMsg ? <Text style={st.info}>{dlMsg}</Text> : null}

      {/* 1. PROFILES LIST OR DETAIL */}
      {subTab === 'profiles' && !selected ? (
        <View style={st.card}>
          <View style={st.toolbar}>
            <TextInput
              value={query}
              onChangeText={(t) => { setQuery(t); setOffset(0); }}
              placeholder="Search by name or email"
              placeholderTextColor={D3.secondary}
              style={st.searchInput}
              testID="admin-pi-search"
            />
            <View style={st.chipRow}>
              {([['all', 'All'], ['allowed', 'Allowed'], ['not_allowed', 'Not allowed'], ['not_asked', 'Not asked']] as [AiFilter, string][]).map(([k, l]) => (
                <Pressable key={k} onPress={() => setAiFilter(k)} style={[st.chip, aiFilter === k ? st.chipActive : null]}>
                  <Text style={[st.chipText, aiFilter === k ? st.chipTextActive : null]}>{l}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {loading ? <ActivityIndicator color={D3.ink} style={{ paddingVertical: 24 }} /> : filteredProfiles.length === 0 ? (
            <View style={st.empty}>
              <Text style={st.emptyTitle}>No profiles match</Text>
              <Text style={st.emptyBody}>Try a different name or email, or clear the filters.</Text>
              <Pressable onPress={() => { setQuery(''); setAiFilter('all'); setOffset(0); }} style={st.outlineBtn}>
                <Text style={st.outlineBtnText}>Clear search and filters</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={st.tableHeader}>
                <Text style={[st.th, { flex: 1.2 }]}>Name</Text>
                <Text style={[st.th, { flex: 1.5 }]}>Email</Text>
                <Text style={[st.th, { flex: 1.2 }]}>Last updated</Text>
                <Text style={[st.th, { flex: 1 }]}>AI summary (xAI)</Text>
                <Text style={[st.th, { width: 110 }]}>Action</Text>
              </View>
              {filteredProfiles.map((r) => (
                <View key={r.id} style={st.tableRow}>
                  <Text style={[st.td, { flex: 1.2, fontWeight: '600' }]}>{r.full_name || '—'}</Text>
                  <Text style={[st.td, { flex: 1.5 }]}>{r.email || '—'}</Text>
                  <Text style={[st.td, { flex: 1.2 }]}>{formatEt(r.updated_at)}</Text>
                  <View style={{ flex: 1 }}><AiStatusBadge allowed={r.pi_ai_summary_allowed} /></View>
                  <Pressable onPress={() => { void openProfile(r.id); }} style={{ width: 110 }}>
                    <Text style={st.link}>View profile</Text>
                  </Pressable>
                </View>
              ))}
              <View style={st.pager}>
                <Text style={st.pagerText}>Showing {offset + 1}–{Math.min(offset + filteredProfiles.length, totalProfiles)} of {totalProfiles}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - 25))} style={[st.pageBtn, offset === 0 ? st.disabledBtn : null]}>
                    <Text style={st.pageBtnText}>Previous</Text>
                  </Pressable>
                  <Pressable disabled={offset + 25 >= totalProfiles} onPress={() => setOffset(offset + 25)} style={[st.pageBtn, offset + 25 >= totalProfiles ? st.disabledBtn : null]}>
                    <Text style={st.pageBtnText}>Next</Text>
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </View>
      ) : null}

      {/* 1b. PROFILE DETAIL VIEW */}
      {subTab === 'profiles' && selected ? (
        <View style={{ gap: 14 }}>
          <View style={st.detailTop}>
            <View style={{ gap: 4 }}>
              <Pressable onPress={() => setSelected(null)}><Text style={st.link}>← Back to Pi Profiles</Text></Pressable>
              <Text style={st.detailName}>{selected.full_name || selected.email || selected.user_id}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Text style={st.meta}>{selected.email || '—'}</Text>
                <Text style={st.meta}>Updated {formatEt(selected.updated_at)}</Text>
                <AiStatusBadge allowed={selected.pi_ai_summary_allowed} />
              </View>
            </View>
            <Pressable
              onPress={() => { setDlTarget({ userId: selected.user_id, label: selected.full_name || selected.email || selected.user_id }); setDlReason(''); }}
              style={st.darkBtn}
              testID="admin-pi-download-btn"
            >
              <Text style={st.darkBtnText}>Download</Text>
            </Pressable>
          </View>

          {/* AI summary card (4px coral left edge when AI summary used; grey left edge + Legal text when absent) */}
          <View style={[st.card, st.summaryCard, selected.ai_summary_used ? st.summaryCardCoral : st.summaryCardGrey]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={st.sectionTitle}>{S.settings_ai_summary_label}</Text>
              <Text style={st.meta}>{selected.ai_summary_used ? 'Generated ' + formatEt(selected.updated_at) : ''}</Text>
            </View>
            {selected.ai_summary_used ? (
              <Text style={st.summaryText}>{selected.summary}</Text>
            ) : (
              <Text style={st.meta}>
                {selected.pi_ai_summary_allowed === true ? S.admin_no_ai_summary_pending : S.admin_no_ai_summary_not_allowed}
              </Text>
            )}
          </View>

          {/* 7 Collapsible detail cards titled verbatim from Legal 'What Pi uses' */}
          {S.uses.map((title, idx) => {
            const isOpen = Boolean(openSections[idx]);
            return (
              <View key={title} style={st.card}>
                <Pressable
                  onPress={() => setOpenSections((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  style={st.collapseHeader}
                  accessibilityRole="button"
                >
                  <Text style={st.sectionTitle}>{title}</Text>
                  <Feather name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={D3.ink} />
                </Pressable>
                {isOpen ? (
                  <Text style={st.jsonBlock}>
                    {JSON.stringify(
                      idx === 0 ? { budget: selected.data?.budget, move_in: selected.data?.move_in, room: selected.data?.room, lifestyle: selected.data?.lifestyle, matchmaker: selected.data?.matchmaker }
                      : idx === 1 ? { areas: selected.data?.areas, top_place_categories: selected.data?.activity?.top_place_categories }
                      : idx === 2 ? { listings_viewed_count: selected.data?.activity?.listings_viewed_count, listings_saved_count: selected.data?.activity?.listings_saved_count, top_saved_amenities: selected.data?.activity?.top_saved_amenities }
                      : idx === 3 ? { likes_count: selected.data?.activity?.likes_count, passes_count: selected.data?.activity?.passes_count, viewed_roommate_lifestyle_signals: selected.data?.activity?.viewed_roommate_lifestyle_signals }
                      : idx === 4 ? { groups_joined: selected.data?.activity?.groups_joined }
                      : idx === 5 ? { super_messages_sent: selected.data?.activity?.super_messages_sent }
                      : { ai_summary_allowed: selected.pi_ai_summary_allowed, ai_summary_used: selected.ai_summary_used },
                      null,
                      2,
                    )}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* 2. BULK EXPORT */}
      {subTab === 'bulk' ? (
        <View style={st.bulkGrid}>
          <View style={[st.card, { flex: 1.4, gap: 14 }]}>
            <Text style={st.sectionTitle}>Bulk export</Text>
            <Text style={st.meta}>Date range is based on</Text>
            <View style={st.segmented}>
              <Pressable onPress={() => setBasis('signup')} style={[st.segBtn, basis === 'signup' ? st.segActive : null]}>
                <Text style={st.segText}>Signup date</Text>
              </Pressable>
              <Pressable onPress={() => setBasis('last_updated')} style={[st.segBtn, basis === 'last_updated' ? st.segActive : null]}>
                <Text style={st.segText}>Last updated</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={st.fieldLabel}>From (YYYY-MM-DD)</Text>
                <TextInput value={fromDate} onChangeText={setFromDate} style={st.input} testID="admin-pi-bulk-from" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.fieldLabel}>To (YYYY-MM-DD)</Text>
                <TextInput value={toDate} onChangeText={setToDate} style={st.input} testID="admin-pi-bulk-to" />
              </View>
            </View>
            <View>
              <Text style={st.fieldLabel}>Reason (required, at least 10 characters)</Text>
              <TextInput
                value={bulkReason}
                onChangeText={(t) => setBulkReason(t.slice(0, MAX_REASON))}
                multiline
                numberOfLines={3}
                style={[st.input, { minHeight: 84, textAlignVertical: 'top' }]}
                testID="admin-pi-bulk-reason"
              />
              <View style={st.counterRow}>
                <Text style={st.meta}>{bulkReasonLen < MIN_REASON ? (MIN_REASON - bulkReasonLen) + ' more characters needed' : 'Ready'}</Text>
                <Text style={st.meta}>{bulkReasonLen}/{MAX_REASON}</Text>
              </View>
            </View>
            {bulkErr ? <Text style={st.err}>{bulkErr}</Text> : null}
            <Pressable
              onPress={() => { void runBulkExport(); }}
              disabled={bulkBusy || bulkReasonLen < MIN_REASON}
              style={[st.coralBtn, bulkBusy || bulkReasonLen < MIN_REASON ? st.disabledBtn : null]}
              testID="admin-pi-bulk-submit"
            >
              <Text style={st.coralBtnText}>{bulkBusy ? 'Exporting…' : 'Export ZIP'}</Text>
            </Pressable>
            {bulkResult ? (
              <View style={st.doneBox}>
                <Text style={st.doneTitle}>
                  {bulkResult.count > 0 ? 'Export ready. ' + (bulkResult.fileName || 'pi-profiles.zip') + ' · ' + bulkResult.count + ' profile(s).' : 'No profiles matched this date range.'}
                </Text>
                {bulkResult.signedUrl ? (
                  <Pressable onPress={() => { if (Platform.OS === 'web') window.open(bulkResult.signedUrl!, '_blank', 'noopener,noreferrer'); }}>
                    <Text style={st.link}>Download ZIP (expires in 60 seconds)</Text>
                  </Pressable>
                ) : null}
                <Text style={st.meta}>{S.admin_download_retention_line}</Text>
              </View>
            ) : null}
          </View>
          <View style={[st.card, { flex: 1, gap: 10 }]}>
            <Text style={st.sectionTitle}>Export contents</Text>
            <Text style={st.meta}>One Markdown file per matching user (profiles/&lt;user_id&gt;.md) plus index.csv with signup date, last updated time, version, AI summary flag, and summary.</Text>
            <Text style={st.meta}>Signed download links expire in 60 seconds with Cache-Control: no-store. Every export is logged in the audit log.</Text>
            <Text style={st.meta}>{S.admin_download_retention_line}</Text>
          </View>
        </View>
      ) : null}

      {/* 3. AUDIT LOG */}
      {subTab === 'audit' ? (
        <View style={st.card}>
          <View style={st.toolbar}>
            <TextInput
              value={auditQuery}
              onChangeText={setAuditQuery}
              placeholder="Search admin, user, or reason"
              placeholderTextColor={D3.secondary}
              style={st.searchInput}
            />
            <View style={st.chipRow}>
              {([['all', 'All'], ['viewed', 'Viewed'], ['downloaded', 'Downloaded'], ['exported', 'Exported'], ['deleted', 'Deleted']] as [AuditActionFilter, string][]).map(([k, l]) => (
                <Pressable key={k} onPress={() => { setAuditAction(k); setAuditOffset(0); }} style={[st.chip, auditAction === k ? st.chipActive : null]}>
                  <Text style={[st.chipText, auditAction === k ? st.chipTextActive : null]}>{l}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => { void loadAudit(); }} style={st.darkBtn}><Text style={st.darkBtnText}>Apply</Text></Pressable>
          </View>
          <View style={st.tableHeader}>
            <Text style={[st.th, { flex: 1.2 }]}>Time (ET)</Text>
            <Text style={[st.th, { flex: 1 }]}>Admin</Text>
            <Text style={[st.th, { flex: 0.9 }]}>Action</Text>
            <Text style={[st.th, { flex: 1 }]}>Target</Text>
            <Text style={[st.th, { flex: 1.5 }]}>Reason</Text>
            <Text style={[st.th, { width: 60 }]}>IP</Text>
          </View>
          {auditRows.map((a) => (
            <View key={a.id} style={st.tableRow}>
              <Text style={[st.td, { flex: 1.2 }]}>{formatEt(a.created_at)}</Text>
              <Text style={[st.td, { flex: 1 }]}>{a.actor_label}</Text>
              <View style={{ flex: 0.9 }}><View style={[st.badge, st.badgeAllowed]}><Text style={st.badgeText}>{a.action.replace('pi_profile.', '')}</Text></View></View>
              <Text style={[st.td, { flex: 1 }]}>{a.target_label || '—'}</Text>
              <Text style={[st.td, { flex: 1.5 }]}>{a.reason || '—'}</Text>
              <Text style={[st.td, { width: 60 }]}>—</Text>
            </View>
          ))}
          <View style={st.pager}>
            <Text style={st.pagerText}>{auditTotal} audit entries</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable disabled={auditOffset === 0} onPress={() => setAuditOffset(Math.max(0, auditOffset - 25))} style={[st.pageBtn, auditOffset === 0 ? st.disabledBtn : null]}><Text style={st.pageBtnText}>Newer</Text></Pressable>
              <Pressable disabled={auditOffset + 25 >= auditTotal} onPress={() => setAuditOffset(auditOffset + 25)} style={[st.pageBtn, auditOffset + 25 >= auditTotal ? st.disabledBtn : null]}><Text style={st.pageBtnText}>Older</Text></Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* 4. PRIVACY REQUESTS (45-day SLA wired to support_tickets category='privacy') */}
      {subTab === 'privacy_requests' ? (
        <View style={st.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={st.sectionTitle}>Pi profile copy &amp; correction requests (45-day SLA)</Text>
            <Text style={st.meta}>{privOverdue} overdue · {privDueSoon} due within 7 days</Text>
          </View>
          {privRows.length === 0 ? (
            <Text style={st.meta}>No open privacy copy or correction requests.</Text>
          ) : (
            privRows.map((p) => (
              <View key={p.ticket_id} style={st.tableRow}>
                <View style={{ flex: 1.4 }}>
                  <Text style={[st.td, { fontWeight: '700' }]}>#{p.ticket_number} · {p.subject}</Text>
                  <Text style={st.meta}>{p.full_name || p.email || 'Unknown user'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[st.td, p.sla_status === 'overdue' ? { color: D3.error, fontWeight: '700' } : null]}>
                    Due {formatEt(p.sla_due_at)}
                  </Text>
                  <Text style={st.meta}>{p.sla_status === 'resolved' ? 'Resolved' : p.days_remaining + ' day(s) remaining (' + p.sla_status + ')'}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  {p.user_id && p.has_pi_profile ? (
                    <Pressable onPress={() => { setDlTarget({ userId: p.user_id!, label: p.full_name || p.email || p.user_id! }); setDlReason('Fulfilling privacy ticket #' + p.ticket_number); }}>
                      <Text style={st.link}>Download</Text>
                    </Pressable>
                  ) : null}
                  {p.status !== 'resolved' ? (
                    <Pressable onPress={() => { setFulfillTarget(p); setFulfillReason(''); }} style={st.darkBtn}>
                      <Text style={st.darkBtnText}>Mark fulfilled</Text>
                    </Pressable>
                  ) : <View style={[st.badge, st.badgeAllowed]}><Text style={st.badgeText}>Resolved</Text></View>}
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {/* DOWNLOAD REASON MODAL (min 10 chars) */}
      <Modal visible={dlTarget !== null} transparent animationType="fade" onRequestClose={() => setDlTarget(null)}>
        <View style={st.scrim}>
          <View style={st.modalCard} testID="admin-pi-download-modal">
            <Text style={st.sectionTitle}>Download Pi profile</Text>
            <Text style={st.meta}>Target: {dlTarget?.label}. The reason is saved in the audit log.</Text>
            <Text style={st.fieldLabel}>Reason (required, at least 10 characters)</Text>
            <TextInput
              value={dlReason}
              onChangeText={(t) => setDlReason(t.slice(0, MAX_REASON))}
              multiline
              numberOfLines={3}
              style={[st.input, { minHeight: 88, textAlignVertical: 'top' }]}
              testID="admin-pi-download-reason"
            />
            <View style={st.counterRow}>
              <Text style={st.meta}>{dlReasonLen < MIN_REASON ? (MIN_REASON - dlReasonLen) + ' more characters needed' : 'Ready'}</Text>
              <Text style={st.meta}>{dlReasonLen}/{MAX_REASON}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
              <Pressable onPress={() => setDlTarget(null)} style={st.outlineBtn}><Text style={st.outlineBtnText}>Cancel</Text></Pressable>
              <Pressable
                onPress={() => { void runDownload(); }}
                disabled={dlBusy || dlReasonLen < MIN_REASON}
                style={[st.darkBtn, dlBusy || dlReasonLen < MIN_REASON ? st.disabledBtn : null]}
                testID="admin-pi-download-confirm"
              >
                <Text style={[st.darkBtnText, dlBusy || dlReasonLen < MIN_REASON ? { color: D3.disabledInk } : null]}>{dlBusy ? 'Downloading…' : 'Download'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* FULFILL PRIVACY REQUEST MODAL */}
      <Modal visible={fulfillTarget !== null} transparent animationType="fade" onRequestClose={() => setFulfillTarget(null)}>
        <View style={st.scrim}>
          <View style={st.modalCard}>
            <Text style={st.sectionTitle}>Mark privacy request #{fulfillTarget?.ticket_number} fulfilled</Text>
            <Text style={st.fieldLabel}>Reason / fulfillment note (at least 10 characters)</Text>
            <TextInput
              value={fulfillReason}
              onChangeText={(t) => setFulfillReason(t.slice(0, MAX_REASON))}
              multiline
              numberOfLines={3}
              style={[st.input, { minHeight: 84, textAlignVertical: 'top' }]}
            />
            <View style={st.counterRow}>
              <Text style={st.meta}>{fulfillReasonLen < MIN_REASON ? (MIN_REASON - fulfillReasonLen) + ' more characters needed' : 'Ready'}</Text>
              <Text style={st.meta}>{fulfillReasonLen}/{MAX_REASON}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
              <Pressable onPress={() => setFulfillTarget(null)} style={st.outlineBtn}><Text style={st.outlineBtnText}>Cancel</Text></Pressable>
              <Pressable disabled={fulfillReasonLen < MIN_REASON} onPress={() => { void runFulfill(); }} style={[st.darkBtn, fulfillReasonLen < MIN_REASON ? st.disabledBtn : null]}>
                <Text style={st.darkBtnText}>Confirm fulfilled</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 16 },
  subTabBar: { flexDirection: 'row', gap: 20, borderBottomWidth: 1, borderBottomColor: D3.hairline },
  subTabBtn: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  subTabActive: { borderBottomColor: D3.ink },
  subTabText: { fontSize: 15, fontWeight: '600', color: D3.secondary },
  subTabTextActive: { color: D3.ink },
  card: { backgroundColor: D3.card, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', padding: 20 },
  toolbar: { flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 },
  searchInput: { flex: 1, minWidth: 220, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: D3.hairline, paddingHorizontal: 14, fontSize: 16, color: D3.ink },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: D3.hairline, justifyContent: 'center', backgroundColor: D3.card },
  chipActive: { backgroundColor: D3.ink, borderColor: D3.ink },
  chipText: { fontSize: 14, fontWeight: '600', color: D3.ink },
  chipTextActive: { color: '#FFFFFF' },
  tableHeader: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: D3.hairline, gap: 10 },
  th: { fontSize: 14, fontWeight: '700', color: D3.secondary },
  tableRow: { flexDirection: 'row', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: D3.hairline, alignItems: 'center', gap: 10 },
  td: { fontSize: 14, color: D3.ink },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeAllowed: { backgroundColor: D3.canvas, borderWidth: 1, borderColor: D3.hairline },
  badgeNotAllowed: { backgroundColor: D3.card, borderWidth: 1, borderColor: D3.hairline, borderStyle: 'dashed' },
  badgeNotAsked: { backgroundColor: D3.card, borderWidth: 1, borderColor: D3.hairline },
  badgeText: { fontSize: 14, fontWeight: '600', color: D3.ink },
  link: { fontSize: 14, fontWeight: '700', color: D3.ink, textDecorationLine: 'underline' },
  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  pagerText: { fontSize: 14, color: D3.secondary },
  pageBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: D3.hairline, justifyContent: 'center' },
  pageBtnText: { fontSize: 14, fontWeight: '600', color: D3.ink },
  empty: { paddingVertical: 32, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: D3.ink },
  emptyBody: { fontSize: 14, color: D3.secondary, marginBottom: 8 },
  detailTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 },
  detailName: { fontSize: 22, fontWeight: '800', color: D3.ink, marginTop: 6 },
  meta: { fontSize: 14, color: D3.secondary },
  summaryCard: { borderLeftWidth: 4 },
  summaryCardCoral: { borderLeftColor: D3.coral },
  summaryCardGrey: { borderLeftColor: '#C9CDD3' },
  summaryText: { fontSize: 15, lineHeight: 22, color: D3.ink },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: D3.ink },
  collapseHeader: { minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  jsonBlock: { fontSize: 13, color: D3.secondary, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, marginTop: 8 },
  bulkGrid: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  segmented: { flexDirection: 'row', backgroundColor: D3.canvas, borderRadius: 10, padding: 4, gap: 4 },
  segBtn: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segActive: { backgroundColor: D3.card, borderWidth: 2, borderColor: D3.ink },
  segText: { fontSize: 14, fontWeight: '700', color: D3.ink },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: D3.ink, marginBottom: 6, marginTop: 8 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: D3.hairline, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: D3.ink },
  counterRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  darkBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 10, backgroundColor: D3.ink, alignItems: 'center', justifyContent: 'center' },
  darkBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  coralBtn: { minHeight: 48, paddingHorizontal: 20, borderRadius: 10, backgroundColor: D3.coral, alignItems: 'center', justifyContent: 'center' },
  coralBtnText: { fontSize: 15, fontWeight: '700', color: D3.ink },
  outlineBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1.5, borderColor: D3.hairline, alignItems: 'center', justifyContent: 'center' },
  outlineBtnText: { fontSize: 14, fontWeight: '700', color: D3.ink },
  disabledBtn: { backgroundColor: D3.disabledBg, borderColor: D3.disabledBg },
  doneBox: { padding: 14, borderRadius: 12, backgroundColor: D3.canvas, gap: 6 },
  doneTitle: { fontSize: 15, fontWeight: '700', color: D3.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(17,17,17,0.48)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxWidth: 520, backgroundColor: D3.card, borderRadius: 16, padding: 24, gap: 8 },
  err: { fontSize: 14, fontWeight: '600', color: D3.error },
  info: { fontSize: 14, fontWeight: '600', color: D3.ink },
});
