import { safeInitials } from '../../utils/displayName';
import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, R, Card, Button, Avatar, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getRenterReviews,
  submitRenterReply,
  reportReview,
  getReportedReviewIds,
  getHostReviewsWrittenByMe,
  getEligibleHostsToReview,
  submitHostReview,
  updateHostReview,
  deleteHostReview,
  HOST_REVIEW_TAGS,
  RenterReview,
  ReviewSummary,
  HostReviewWrittenByMe,
  EligibleHostToReview,
} from '../../services/reviewService';

type Tab = 'received' | 'written';

function initialsOf(name: string | null | undefined): string {
  return safeInitials(name);
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const d = Math.round(ms / 86400000);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.round(d / 7)}w ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}

export default function WebRenterReviewsScreen() {
  const { user } = useAuth();
  const [tab, setTab] = React.useState<Tab>('received');
  const [reviews, setReviews] = React.useState<RenterReview[]>([]);
  const [summary, setSummary] = React.useState<ReviewSummary>({ averageRating: null, reviewCount: 0, starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  const [loading, setLoading] = React.useState(true);
  const [replying, setReplying] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState('');

  const [writtenLoading, setWrittenLoading] = React.useState(true);
  const [written, setWritten] = React.useState<HostReviewWrittenByMe[]>([]);
  const [eligibleHosts, setEligibleHosts] = React.useState<EligibleHostToReview[]>([]);
  const [reportedReplyIds, setReportedReplyIds] = React.useState<Set<string>>(new Set());
  const [reportingReplyId, setReportingReplyId] = React.useState<string | null>(null);

  const [composeFor, setComposeFor] = React.useState<EligibleHostToReview | null>(null);
  const [composeRating, setComposeRating] = React.useState(0);
  const [composeText, setComposeText] = React.useState('');
  const [composeTags, setComposeTags] = React.useState<string[]>([]);
  const [submittingReview, setSubmittingReview] = React.useState(false);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editRating, setEditRating] = React.useState(0);
  const [editText, setEditText] = React.useState('');
  const [editTags, setEditTags] = React.useState<string[]>([]);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const r = await getRenterReviews(user.id);
      setReviews(r.reviews);
      setSummary(r.summary);
    } catch (err) {
      console.warn('[WebRenterReviews] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadWritten = React.useCallback(async () => {
    if (!user) { setWrittenLoading(false); return; }
    setWrittenLoading(true);
    try {
      const [w, eh] = await Promise.all([
        getHostReviewsWrittenByMe(user.id),
        getEligibleHostsToReview(user.id),
      ]);
      setWritten(w);
      setEligibleHosts(eh);
      const replyIds = w.filter((r) => r.host_reply).map((r) => r.id);
      if (replyIds.length > 0) {
        const reported = await getReportedReviewIds(user.id, 'host', replyIds);
        setReportedReplyIds(reported);
      } else {
        setReportedReplyIds(new Set());
      }
    } catch (err) {
      console.warn('[WebRenterReviews] loadWritten failed', err);
    } finally {
      setWrittenLoading(false);
    }
  }, [user]);

  useFocusEffect(React.useCallback(() => { load(); loadWritten(); }, [load, loadWritten]));

  const onReply = async (reviewId: string) => {
    if (!user || !replyText.trim()) return;
    try {
      const res = await submitRenterReply(reviewId, user.id, replyText.trim());
      if (res.success) {
        setReplying(null);
        setReplyText('');
        notify('Reply posted');
        load();
      } else {
        notify(res.error || 'Failed to post reply');
      }
    } catch (e: any) {
      notify(e?.message || 'Failed to post reply');
    }
  };

  const onReport = async (reviewId: string) => {
    if (!user) return;
    try {
      const res = await reportReview(reviewId, 'renter', user.id, 'Reported from web');
      if (res?.success !== false) notify('Thanks — review reported');
      else notify(res.error || 'Failed to report');
    } catch (e: any) {
      notify(e?.message || 'Failed to report');
    }
  };

  const startEdit = (r: HostReviewWrittenByMe) => {
    setEditingId(r.id);
    setEditRating(r.rating);
    setEditText(r.review_text || '');
    setEditTags(r.tags || []);
    setConfirmDeleteId(null);
  };

  const cancelEdit = () => {
    if (savingEdit) return;
    setEditingId(null);
  };

  const toggleEditTag = (tag: string) => {
    setEditTags((prev) => prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]);
  };

  const saveEdit = async (reviewId: string) => {
    if (!user) return;
    if (editRating === 0) { notify('Please choose a rating'); return; }
    setSavingEdit(true);
    try {
      const res = await updateHostReview(reviewId, user.id, {
        rating: editRating,
        reviewText: editText.trim() || null,
        tags: editTags,
      });
      if (res.success) {
        notify('Review updated');
        setEditingId(null);
        await loadWritten();
      } else {
        notify(res.error || 'Failed to update review');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const onDeleteWritten = async (reviewId: string) => {
    if (!user) return;
    setDeletingId(reviewId);
    try {
      const res = await deleteHostReview(reviewId, user.id);
      if (res.success) {
        notify('Review deleted');
        setConfirmDeleteId(null);
        if (editingId === reviewId) setEditingId(null);
        await loadWritten();
      } else {
        notify(res.error || 'Failed to delete review');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const onReportHostReply = async (reviewId: string) => {
    if (!user) return;
    if (reportedReplyIds.has(reviewId)) return;
    if (reportingReplyId === reviewId) return;
    setReportingReplyId(reviewId);
    try {
      const res = await reportReview(reviewId, 'host', user.id, 'Inappropriate host reply', 'Reported from web — host reply');
      const alreadyReported = res?.success === false && /already reported/i.test(res.error || '');
      if (res?.success !== false || alreadyReported) {
        setReportedReplyIds((prev) => {
          const next = new Set(prev);
          next.add(reviewId);
          return next;
        });
        notify(alreadyReported ? "You've already reported this reply" : 'Thanks — reply reported');
      } else {
        notify(res.error || 'Failed to report');
      }
    } catch (e: any) {
      notify(e?.message || 'Failed to report');
    } finally {
      setReportingReplyId(null);
    }
  };

  const startCompose = (host: EligibleHostToReview) => {
    setComposeFor(host);
    setComposeRating(0);
    setComposeText('');
    setComposeTags([]);
  };

  const cancelCompose = () => {
    if (submittingReview) return;
    setComposeFor(null);
  };

  const toggleComposeTag = (tag: string) => {
    setComposeTags((prev) => prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]);
  };

  const submitCompose = async () => {
    if (!user || !composeFor) return;
    if (composeRating === 0) { notify('Please choose a rating'); return; }
    setSubmittingReview(true);
    try {
      const res = await submitHostReview({
        hostId: composeFor.hostId,
        reviewerId: user.id,
        rating: composeRating,
        reviewText: composeText.trim() || undefined,
        tags: composeTags,
      });
      if (res.success) {
        notify('Host review submitted');
        setComposeFor(null);
        await loadWritten();
      } else {
        notify(res.error || 'Failed to submit review');
      }
    } catch (e: any) {
      notify(e?.message || 'Failed to submit review');
    } finally {
      setSubmittingReview(false);
    }
  };

  const avg = summary.averageRating ?? 0;
  const totalCount = summary.reviewCount;
  const maxBreakdown = Math.max(1, ...Object.values(summary.starBreakdown));

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 16, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <H2>Renter reviews</H2>
        <Sub style={{ marginTop: 6, marginBottom: 20 }}>How past hosts have rated you as a renter</Sub>

        <View style={s.summary}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: summary.reviewCount >= 3 && avg ? 38 : 16, fontWeight: '800', color: C.ink, textAlign: 'center' }}>{summary.reviewCount >= 3 && avg ? avg.toFixed(1) : 'Not enough reviews for an average yet.'}</Text>
            {summary.reviewCount >= 3 ? <Stars value={Math.round(avg)} /> : null}
            <Sub style={{ fontSize: 14, marginTop: 4 }}>
              {totalCount > 0 ? `${summary.reviewCount >= 3 ? 'Avg rating · ' : ''}${totalCount} review${totalCount === 1 ? '' : 's'}` : 'No reviews yet'}
            </Sub>
          </View>
          <View style={{ flex: 2, gap: 6 }}>
            {[5, 4, 3, 2, 1].map((n) => {
              const count = summary.starBreakdown[n] || 0;
              const pct = totalCount > 0 ? Math.round((count / maxBreakdown) * 100) : 0;
              return (
                <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ width: 16, fontSize: 14, color: C.ink3 }}>{n}★</Text>
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: C.bg3 }}>
                    <View style={{ height: '100%', borderRadius: 3, backgroundColor: '#111111', width: `${pct}%` as any }} />
                  </View>
                  <Text style={{ width: 24, fontSize: 14, color: C.ink3, textAlign: 'right' }}>{count}</Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={s.tabs}>
          {([
            { k: 'received' as Tab, label: `Received · ${reviews.length}` },
            { k: 'written' as Tab, label: `Written by you · ${written.length}` },
          ]).map((t) => (
            <Pressable key={t.k} onPress={() => setTab(t.k)} style={[s.tab, tab === t.k && s.tabActive]}>
              <Text style={[s.tabText, tab === t.k && s.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'received' ? (
          loading ? (
            <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
          ) : reviews.length === 0 ? (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                <Feather name="star" size={32} color={C.ink4} />
                <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>No reviews yet</Text>
                <Sub style={{ marginTop: 4 }}>After your first stay, your host can review you here.</Sub>
              </View>
            </Card>
          ) : (
            <View style={{ gap: 14 }}>
              {reviews.map((r) => (
                <Card key={r.id}>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Avatar initials={initialsOf(r.reviewer_name)} size={48} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink }}>{r.reviewer_name || 'Verified host'}</Text>
                      <Sub style={{ fontSize: 14 }}>{timeAgo(r.created_at)}</Sub>
                      <View style={{ marginTop: 6 }}><Stars value={r.rating} /></View>
                      {r.review_text ? (
                        <Sub style={{ marginTop: 12, color: C.ink2, lineHeight: 21 }}>{r.review_text}</Sub>
                      ) : null}
                      {r.tags && r.tags.length > 0 ? (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                          {r.tags.map((t: string) => (
                            <View key={t} style={s.tag}>
                              <Text style={{ fontSize: 14, color: C.ink2, fontWeight: '600' }}>{t}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                      {r.renter_reply ? (
                        <View style={s.replyBox}>
                          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>Your reply</Text>
                          <Sub style={{ marginTop: 4, color: C.ink2 }}>{r.renter_reply}</Sub>
                        </View>
                      ) : null}
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        {!r.renter_reply ? (
                          <Button label="Reply" size="sm" variant="outline" onPress={() => { setReplying(r.id); setReplyText(''); }} />
                        ) : null}
                        <Button label="Report" size="sm" variant="ghost" onPress={() => onReport(r.id)} />
                      </View>
                      {replying === r.id ? (
                        <View style={{ marginTop: 10, gap: 8 }}>
                          <ReplyInput value={replyText} onChange={setReplyText} />
                          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                            <Button label="Cancel" size="sm" variant="outline" onPress={() => { setReplying(null); setReplyText(''); }} />
                            <Button label="Submit reply" size="sm" onPress={() => onReply(r.id)} />
                          </View>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          )
        ) : (
          <WrittenTab
            loading={writtenLoading}
            written={written}
            eligibleHosts={eligibleHosts}
            composeFor={composeFor}
            composeRating={composeRating}
            composeText={composeText}
            composeTags={composeTags}
            submittingReview={submittingReview}
            onStartCompose={startCompose}
            onCancelCompose={cancelCompose}
            onSetRating={setComposeRating}
            onSetText={setComposeText}
            onToggleTag={toggleComposeTag}
            onSubmit={submitCompose}
            editingId={editingId}
            editRating={editRating}
            editText={editText}
            editTags={editTags}
            savingEdit={savingEdit}
            deletingId={deletingId}
            confirmDeleteId={confirmDeleteId}
            onStartEdit={startEdit}
            onCancelEdit={cancelEdit}
            onSetEditRating={setEditRating}
            onSetEditText={setEditText}
            onToggleEditTag={toggleEditTag}
            onSaveEdit={saveEdit}
            onAskDelete={setConfirmDeleteId}
            onConfirmDelete={onDeleteWritten}
            onReportReply={onReportHostReply}
            reportedReplyIds={reportedReplyIds}
            reportingReplyId={reportingReplyId}
          />
        )}
      </ScrollView>
    </WebPage>
  );
}

function WrittenTab(props: {
  loading: boolean;
  written: HostReviewWrittenByMe[];
  eligibleHosts: EligibleHostToReview[];
  composeFor: EligibleHostToReview | null;
  composeRating: number;
  composeText: string;
  composeTags: string[];
  submittingReview: boolean;
  onStartCompose: (h: EligibleHostToReview) => void;
  onCancelCompose: () => void;
  onSetRating: (n: number) => void;
  onSetText: (v: string) => void;
  onToggleTag: (t: string) => void;
  onSubmit: () => void;
  editingId: string | null;
  editRating: number;
  editText: string;
  editTags: string[];
  savingEdit: boolean;
  deletingId: string | null;
  confirmDeleteId: string | null;
  onStartEdit: (r: HostReviewWrittenByMe) => void;
  onCancelEdit: () => void;
  onSetEditRating: (n: number) => void;
  onSetEditText: (v: string) => void;
  onToggleEditTag: (t: string) => void;
  onSaveEdit: (id: string) => void;
  onAskDelete: (id: string | null) => void;
  onConfirmDelete: (id: string) => void;
  onReportReply: (id: string) => void;
  reportedReplyIds: Set<string>;
  reportingReplyId: string | null;
}) {
  const {
    loading, written, eligibleHosts, composeFor,
    composeRating, composeText, composeTags, submittingReview,
    onStartCompose, onCancelCompose, onSetRating, onSetText, onToggleTag, onSubmit,
    editingId, editRating, editText, editTags, savingEdit, deletingId, confirmDeleteId,
    onStartEdit, onCancelEdit, onSetEditRating, onSetEditText, onToggleEditTag,
    onSaveEdit, onAskDelete, onConfirmDelete, onReportReply, reportedReplyIds, reportingReplyId,
  } = props;

  if (loading) {
    return <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>;
  }

  return (
    <View style={{ gap: 18 }}>
      <Card>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: 16, marginBottom: 4 }}>Review a host you've worked with</Text>
        <Sub style={{ marginBottom: 12 }}>Share what it was like working with hosts from past stays, showings, or accepted inquiries.</Sub>
        {eligibleHosts.length === 0 ? (
          <View style={{ alignItems: 'center', paddingVertical: 18 }}>
            <Feather name="home" size={28} color={C.ink4} />
            <Text style={{ marginTop: 8, fontWeight: '700', color: C.ink }}>No eligible hosts yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>
              Hosts from your confirmed bookings, accepted inquiries, or confirmed showings will appear here for you to review.
            </Sub>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {eligibleHosts.map((h) => {
              const basisLabel =
                h.basis === 'booking' ? 'Stayed at'
                : h.basis === 'showing' ? 'Toured'
                : 'Inquiry accepted for';
              const badgeLabel =
                h.basis === 'booking' ? 'Stay'
                : h.basis === 'showing' ? 'Showing'
                : 'Inquiry';
              const badgeStyle =
                h.basis === 'booking' ? s.badgeStay
                : h.basis === 'showing' ? s.badgeShowing
                : s.badgeInquiry;
              return (
              <View key={h.hostId} style={s.eligibleRow}>
                <Avatar initials={initialsOf(h.hostName)} size={40} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ fontWeight: '700', color: C.ink }}>{h.hostName}</Text>
                    <View style={[s.basisBadge, badgeStyle]}>
                      <Text style={s.basisBadgeText}>{badgeLabel}</Text>
                    </View>
                  </View>
                  {h.listingTitle ? (
                    <Sub style={{ fontSize: 14 }}>{basisLabel} {h.listingTitle}</Sub>
                  ) : (
                    <Sub style={{ fontSize: 14 }}>
                      {h.basis === 'booking' ? 'Past confirmed stay' : h.basis === 'showing' ? 'Confirmed showing' : 'Accepted inquiry'}
                    </Sub>
                  )}
                </View>
                <Button
                  label={composeFor?.hostId === h.hostId ? 'Reviewing…' : 'Review host'}
                  size="sm"
                  variant={composeFor?.hostId === h.hostId ? 'outline' : 'primary'}
                  onPress={() => onStartCompose(h)}
                />
              </View>
              );
            })}
          </View>
        )}

        {composeFor ? (
          <View style={s.composer}>
            <Text style={{ fontWeight: '800', color: C.ink, marginBottom: 8 }}>
              Reviewing {composeFor.hostName}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} onPress={() => onSetRating(n)} hitSlop={6}>
                  <Feather name="star" size={28} color={n <= composeRating ? '#111111' : C.bg3} />
                </Pressable>
              ))}
            </View>
            <TextInput
              value={composeText}
              onChangeText={onSetText}
              multiline
              placeholder="Share details about your experience with this host…"
              placeholderTextColor={C.ink4}
              style={s.input}
              maxLength={1000}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {HOST_REVIEW_TAGS.map((t) => {
                const active = composeTags.includes(t);
                return (
                  <Pressable
                    key={t}
                    onPress={() => onToggleTag(t)}
                    style={[s.tagChip, active && s.tagChipActive]}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '600', color: active ? C.primary : C.ink2 }}>{t}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <Button label="Cancel" size="sm" variant="outline" onPress={onCancelCompose} />
              <Button
                label={submittingReview ? 'Submitting…' : 'Submit review'}
                size="sm"
                onPress={onSubmit}
              />
            </View>
          </View>
        ) : null}
      </Card>

      {written.length === 0 ? (
        <Card>
          <View style={{ alignItems: 'center', paddingVertical: 28 }}>
            <Feather name="edit-3" size={28} color={C.ink4} />
            <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>You haven't reviewed any hosts yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>
              Reviews you write about hosts you've stayed with will show up here.
            </Sub>
          </View>
        </Card>
      ) : (
        <View style={{ gap: 14 }}>
          {written.map((r) => {
            const isEditing = editingId === r.id;
            const isConfirmingDelete = confirmDeleteId === r.id;
            const isDeleting = deletingId === r.id;
            return (
              <Card key={r.id}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Avatar initials={initialsOf(r.host_name)} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: C.ink }}>About {r.host_name || 'host'}</Text>
                    <Sub style={{ fontSize: 14 }}>{timeAgo(r.created_at)}</Sub>

                    {isEditing ? (
                      <View style={s.composer}>
                        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Pressable key={n} onPress={() => onSetEditRating(n)} hitSlop={6}>
                              <Feather name="star" size={26} color={n <= editRating ? '#111111' : C.bg3} />
                            </Pressable>
                          ))}
                        </View>
                        <TextInput
                          value={editText}
                          onChangeText={onSetEditText}
                          multiline
                          placeholder="Update your review…"
                          placeholderTextColor={C.ink4}
                          style={s.input}
                          maxLength={1000}
                        />
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                          {HOST_REVIEW_TAGS.map((t) => {
                            const active = editTags.includes(t);
                            return (
                              <Pressable
                                key={t}
                                onPress={() => onToggleEditTag(t)}
                                style={[s.tagChip, active && s.tagChipActive]}
                              >
                                <Text style={{ fontSize: 14, fontWeight: '600', color: active ? C.primary : C.ink2 }}>{t}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
                          <Button label="Cancel" size="sm" variant="outline" onPress={onCancelEdit} />
                          <Button
                            label={savingEdit ? 'Saving…' : 'Save changes'}
                            size="sm"
                            onPress={() => onSaveEdit(r.id)}
                          />
                        </View>
                      </View>
                    ) : (
                      <>
                        <View style={{ marginTop: 6 }}><Stars value={r.rating} /></View>
                        {r.review_text ? (
                          <Sub style={{ marginTop: 10, color: C.ink2, lineHeight: 21 }}>{r.review_text}</Sub>
                        ) : null}
                        {r.tags && r.tags.length > 0 ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                            {r.tags.map((t: string) => (
                              <View key={t} style={s.tag}>
                                <Text style={{ fontSize: 14, color: C.ink2, fontWeight: '600' }}>{t}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                        {r.host_reply ? (
                          <View style={s.replyBox}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>Host reply</Text>
                              {reportedReplyIds.has(r.id) ? (
                                <View style={s.replyReportedBadge}>
                                  <Feather name="flag" size={12} color={C.ink3} />
                                  <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '700' }}>Reported</Text>
                                </View>
                              ) : (
                                <Pressable
                                  onPress={() => onReportReply(r.id)}
                                  disabled={reportingReplyId === r.id}
                                  hitSlop={6}
                                  style={[s.replyReportBtn, reportingReplyId === r.id && { opacity: 0.5 }]}
                                >
                                  <Feather name="flag" size={12} color={C.ink3} />
                                  <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '600' }}>
                                    {reportingReplyId === r.id ? 'Reporting…' : 'Report'}
                                  </Text>
                                </Pressable>
                              )}
                            </View>
                            <Sub style={{ marginTop: 4, color: C.ink2 }}>{r.host_reply}</Sub>
                          </View>
                        ) : null}
                      </>
                    )}

                    {!isEditing ? (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                        <Button label="Edit" size="sm" variant="outline" onPress={() => onStartEdit(r)} />
                        {!isConfirmingDelete ? (
                          <Button
                            label={isDeleting ? 'Deleting…' : 'Delete'}
                            size="sm"
                            variant="ghost"
                            onPress={() => onAskDelete(r.id)}
                          />
                        ) : (
                          <View style={s.confirmRow}>
                            <Text style={{ fontSize: 14, color: C.ink2, fontWeight: '600' }}>Delete this review?</Text>
                            <Button
                              label={isDeleting ? 'Deleting…' : 'Yes, delete'}
                              size="sm"
                              variant="primary"
                              onPress={() => onConfirmDelete(r.id)}
                            />
                            <Button
                              label="Cancel"
                              size="sm"
                              variant="outline"
                              onPress={() => onAskDelete(null)}
                            />
                          </View>
                        )}
                      </View>
                    ) : null}
                  </View>
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </View>
  );
}

function ReplyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      multiline
      placeholder="Write a thoughtful reply…"
      placeholderTextColor={C.ink4}
      style={s.input}
    />
  );
}

function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Feather key={n} name="star" size={size} color={n <= value ? '#111111' : C.bg3} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 24, padding: 22, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, marginBottom: 18 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
  replyBox: { marginTop: 12, padding: 12, borderRadius: R.md, backgroundColor: C.bg2, borderLeftWidth: 3, borderLeftColor: C.primary },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, minHeight: 90, textAlignVertical: 'top' as any, ...(({ outlineStyle: 'none' } as any)) },
  eligibleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 },
  composer: { marginTop: 18, padding: 16, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 },
  tagChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  tagChipActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  basisBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  basisBadgeText: { fontSize: 14, fontWeight: '700', color: C.ink2, letterSpacing: 0.3 },
  badgeStay: { backgroundColor: C.primaryLight, borderColor: C.primary },
  badgeShowing: { backgroundColor: C.bg, borderColor: '#111111' },
  badgeInquiry: { backgroundColor: C.bg2, borderColor: C.line },
  replyReportBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  replyReportedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingHorizontal: 10, paddingVertical: 8, borderRadius: R.md, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
});
