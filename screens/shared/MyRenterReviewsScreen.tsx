import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  TextInput,
  Platform,
} from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { ScreenKeyboardAwareScrollView } from '../../components/ScreenKeyboardAwareScrollView';
import {
  getRenterReviews,
  submitRenterReply,
  reportReview,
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
import WebRenterReviewsScreen from '../web/WebRenterReviewsScreen';

const ACCENT = '#3ECF8E';

type Tab = 'received' | 'written';

function initialsOf(name: string | null | undefined): string {
  return (name || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const MyRenterReviewsScreen: React.FC = () => {
  if (Platform.OS === 'web') return <WebRenterReviewsScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { alert: showAlert, confirm } = useConfirm();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  const [tab, setTab] = useState<Tab>('received');

  const [reviews, setReviews] = useState<RenterReview[]>([]);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const [writtenLoading, setWrittenLoading] = useState(true);
  const [written, setWritten] = useState<HostReviewWrittenByMe[]>([]);
  const [eligibleHosts, setEligibleHosts] = useState<EligibleHostToReview[]>([]);

  const [composeFor, setComposeFor] = useState<EligibleHostToReview | null>(null);
  const [composeRating, setComposeRating] = useState(0);
  const [composeText, setComposeText] = useState('');
  const [composeTags, setComposeTags] = useState<string[]>([]);
  const [submittingReview, setSubmittingReview] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState(0);
  const [editText, setEditText] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadReceived = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const r = await getRenterReviews(user.id);
      setReviews(r.reviews);
      setSummary(r.summary);
    } catch {
      setReviews([]);
      setSummary(null);
    }
    setLoading(false);
  }, [user]);

  const loadWritten = useCallback(async () => {
    if (!user) { setWrittenLoading(false); return; }
    setWrittenLoading(true);
    try {
      const [w, eh] = await Promise.all([
        getHostReviewsWrittenByMe(user.id),
        getEligibleHostsToReview(user.id),
      ]);
      setWritten(w);
      setEligibleHosts(eh);
    } catch {
      setWritten([]);
      setEligibleHosts([]);
    }
    setWrittenLoading(false);
  }, [user]);

  useFocusEffect(useCallback(() => {
    loadReceived();
    loadWritten();
  }, [loadReceived, loadWritten]));

  const handleSubmitRenterReply = async (reviewId: string) => {
    if (!user || !replyText.trim() || submittingReply) return;
    setSubmittingReply(true);
    const result = await submitRenterReply(reviewId, user.id, replyText.trim());
    if (result.success) {
      setReplyingTo(null);
      setReplyText('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await loadReceived();
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit reply.' });
    }
    setSubmittingReply(false);
  };

  const handleReport = async (reviewId: string) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Report Review',
      message: 'Report this review for moderation?',
      confirmText: 'Report',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    const res = await reportReview(reviewId, 'renter', user.id, 'Reported from My Reviews');
    if (res.success) {
      await showAlert({ title: 'Reported', message: 'Thanks — we will take a look.' });
    } else {
      await showAlert({ title: 'Error', message: res.error || 'Could not submit report.' });
    }
  };

  const handleReportHostReply = async (reviewId: string) => {
    if (!user) return;
    const ok = await confirm({
      title: 'Report Reply',
      message: 'Report this host reply for moderation?',
      confirmText: 'Report',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    const res = await reportReview(reviewId, 'host', user.id, 'Inappropriate host reply', 'Reported from My Reviews');
    if (res.success) {
      await showAlert({ title: 'Reported', message: 'Thanks — we will take a look.' });
    } else {
      await showAlert({ title: 'Error', message: res.error || 'Could not submit report.' });
    }
  };

  const startCompose = (host: EligibleHostToReview) => {
    setComposeFor(host);
    setComposeRating(0);
    setComposeText('');
    setComposeTags([]);
    setEditingId(null);
  };

  const toggleComposeTag = (t: string) =>
    setComposeTags((prev) => prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]);

  const submitCompose = async () => {
    if (!user || !composeFor) return;
    if (composeRating === 0) {
      await showAlert({ title: 'Choose a rating', message: 'Please pick a star rating before submitting.' });
      return;
    }
    setSubmittingReview(true);
    const res = await submitHostReview({
      hostId: composeFor.hostId,
      reviewerId: user.id,
      rating: composeRating,
      reviewText: composeText.trim() || undefined,
      tags: composeTags,
    });
    setSubmittingReview(false);
    if (res.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setComposeFor(null);
      await loadWritten();
      await showAlert({ title: 'Review submitted', message: 'Thanks for sharing your experience.' });
    } else {
      await showAlert({ title: 'Error', message: res.error || 'Could not submit review.' });
    }
  };

  const startEdit = (r: HostReviewWrittenByMe) => {
    setEditingId(r.id);
    setEditRating(r.rating);
    setEditText(r.review_text || '');
    setEditTags(r.tags || []);
    setComposeFor(null);
  };

  const toggleEditTag = (t: string) =>
    setEditTags((prev) => prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]);

  const saveEdit = async (reviewId: string) => {
    if (!user) return;
    if (editRating === 0) {
      await showAlert({ title: 'Choose a rating', message: 'Please pick a star rating.' });
      return;
    }
    setSavingEdit(true);
    const res = await updateHostReview(reviewId, user.id, {
      rating: editRating,
      reviewText: editText.trim() || null,
      tags: editTags,
    });
    setSavingEdit(false);
    if (res.success) {
      setEditingId(null);
      await loadWritten();
    } else {
      await showAlert({ title: 'Error', message: res.error || 'Could not update review.' });
    }
  };

  const askDelete = async (reviewId: string) => {
    const ok = await confirm({
      title: 'Delete review?',
      message: 'This will remove your review of this host.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    if (!user) return;
    setDeletingId(reviewId);
    const res = await deleteHostReview(reviewId, user.id);
    setDeletingId(null);
    if (res.success) {
      if (editingId === reviewId) setEditingId(null);
      await loadWritten();
    } else {
      await showAlert({ title: 'Error', message: res.error || 'Could not delete review.' });
    }
  };

  const renderStars = (value: number, size = 14) => (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Feather key={n} name="star" size={size} color={n <= value ? ACCENT : theme.surface3} />
      ))}
    </View>
  );

  const renderRatingPicker = (value: number, onPick: (n: number) => void) => (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onPick(n)} hitSlop={6}>
          <Feather name="star" size={28} color={n <= value ? ACCENT : theme.surface3} />
        </Pressable>
      ))}
    </View>
  );

  const renderTagChips = (selected: string[], onToggle: (t: string) => void) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {HOST_REVIEW_TAGS.map((t) => {
        const active = selected.includes(t);
        return (
          <Pressable
            key={t}
            onPress={() => onToggle(t)}
            style={[styles.tagChip, active ? styles.tagChipActive : null]}
          >
            <Text style={[styles.tagChipText, active ? { color: ACCENT } : null]}>{t}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>My Reviews</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScreenKeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.tabs}>
          <Pressable
            style={[styles.tab, tab === 'received' ? styles.tabActive : null]}
            onPress={() => setTab('received')}
          >
            <Text style={[styles.tabText, tab === 'received' ? styles.tabTextActive : null]}>
              Received · {reviews.length}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tab, tab === 'written' ? styles.tabActive : null]}
            onPress={() => setTab('written')}
          >
            <Text style={[styles.tabText, tab === 'written' ? styles.tabTextActive : null]}>
              Written · {written.length}
            </Text>
          </Pressable>
        </View>

        {tab === 'received' ? (
          loading ? (
            <View style={styles.loadingWrap}><ActivityIndicator color={ACCENT} /></View>
          ) : (
            <>
              {summary && summary.reviewCount > 0 ? (
                <View style={styles.summaryCard}>
                  <View style={styles.summaryTop}>
                    {summary.reviewCount >= 3 ? (
<Text style={styles.avgRating}>{summary.averageRating?.toFixed(1)}</Text>
) : (
<Text style={[styles.reviewCountText, { flexShrink: 1, maxWidth: 150 }]} testID="reviews-not-enough">Not enough reviews for an average yet.</Text>
)}
                    <View>
                      {summary.reviewCount >= 3 ? renderStars(Math.round(summary.averageRating || 0), 18) : null}
                      <Text style={styles.reviewCountText}>
                        {summary.reviewCount} review{summary.reviewCount !== 1 ? 's' : ''}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Feather name="star" size={32} color={theme.textSecondary} />
                  <Text style={styles.emptyText}>No reviews yet</Text>
                  <Text style={styles.emptySubtext}>After your first stay, your host can review you here.</Text>
                </View>
              )}

              {reviews.map((review) => (
                <View key={review.id} style={styles.reviewCard}>
                  <View style={styles.reviewHeader}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarInitial}>{initialsOf(review.reviewer_name)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reviewerName}>{review.reviewer_name || 'Verified host'}</Text>
                      <Text style={styles.reviewDate}>{formatDate(review.created_at)}</Text>
                    </View>
                  </View>

                  <View style={{ marginBottom: 8 }}>{renderStars(review.rating)}</View>

                  {review.review_text ? (
                    <Text style={styles.reviewText}>{review.review_text}</Text>
                  ) : null}

                  {review.tags && review.tags.length > 0 ? (
                    <View style={styles.tagsRow}>
                      {review.tags.map((t) => (
                        <View key={t} style={styles.tagPill}>
                          <Text style={styles.tagPillText}>{t}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {review.renter_reply ? (
                    <View style={styles.replyBox}>
                      <Text style={styles.replyLabel}>Your reply</Text>
                      <Text style={styles.replyBoxText}>{review.renter_reply}</Text>
                    </View>
                  ) : null}

                  <View style={styles.actionsRow}>
                    {!review.renter_reply ? (
                      <Pressable
                        style={styles.actionBtn}
                        onPress={() => { setReplyingTo(review.id); setReplyText(''); }}
                      >
                        <Feather name="corner-down-right" size={14} color={ACCENT} />
                        <Text style={[styles.actionBtnText, { color: ACCENT }]}>Reply</Text>
                      </Pressable>
                    ) : null}
                    <Pressable style={styles.actionBtn} onPress={() => handleReport(review.id)}>
                      <Feather name="flag" size={14} color={theme.textFaint} />
                      <Text style={styles.actionBtnText}>Report</Text>
                    </Pressable>
                  </View>

                  {replyingTo === review.id ? (
                    <View style={styles.replyInputWrap}>
                      <TextInput
                        style={styles.input}
                        placeholder="Write your reply..."
                        placeholderTextColor={theme.textFaint}
                        value={replyText}
                        onChangeText={setReplyText}
                        multiline
                        maxLength={500}
                      />
                      <View style={styles.replyActions}>
                        <Pressable onPress={() => { setReplyingTo(null); setReplyText(''); }}>
                          <Text style={styles.cancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.submitBtn, !replyText.trim() ? { opacity: 0.4 } : null]}
                          disabled={!replyText.trim() || submittingReply}
                          onPress={() => handleSubmitRenterReply(review.id)}
                        >
                          {submittingReply ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Text style={styles.submitBtnText}>Submit reply</Text>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </>
          )
        ) : (
          writtenLoading ? (
            <View style={styles.loadingWrap}><ActivityIndicator color={ACCENT} /></View>
          ) : (
            <>
              <View style={styles.eligibleCard}>
                <Text style={styles.sectionTitle}>Review a host you've worked with</Text>
                <Text style={styles.sectionSub}>
                  Hosts from confirmed bookings, accepted inquiries, or confirmed showings appear here.
                </Text>

                {eligibleHosts.length === 0 ? (
                  <View style={{ alignItems: 'center', paddingVertical: 18 }}>
                    <Feather name="home" size={26} color={theme.textFaint} />
                    <Text style={styles.emptySubtext}>No eligible hosts yet.</Text>
                  </View>
                ) : (
                  eligibleHosts.map((h) => {
                    const basisLabel =
                      h.basis === 'booking' ? 'Stay'
                      : h.basis === 'showing' ? 'Showing'
                      : 'Inquiry';
                    const isActive = composeFor?.hostId === h.hostId;
                    return (
                      <View key={h.hostId} style={styles.eligibleRow}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarInitial}>{initialsOf(h.hostName)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.reviewerName}>{h.hostName}</Text>
                            <View style={styles.basisBadge}>
                              <Text style={styles.basisBadgeText}>{basisLabel}</Text>
                            </View>
                          </View>
                          {h.listingTitle ? (
                            <Text style={styles.reviewDate} numberOfLines={1}>{h.listingTitle}</Text>
                          ) : null}
                        </View>
                        <Pressable
                          style={[styles.smallBtn, isActive ? styles.smallBtnOutline : null]}
                          onPress={() => startCompose(h)}
                        >
                          <Text style={[styles.smallBtnText, isActive ? { color: ACCENT } : null]}>
                            {isActive ? 'Reviewing…' : 'Review'}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })
                )}

                {composeFor ? (
                  <View style={styles.composer}>
                    <Text style={styles.composerTitle}>Reviewing {composeFor.hostName}</Text>
                    <View style={{ marginVertical: 10 }}>
                      {renderRatingPicker(composeRating, setComposeRating)}
                    </View>
                    <TextInput
                      style={styles.input}
                      placeholder="Share details about your experience with this host…"
                      placeholderTextColor={theme.textFaint}
                      value={composeText}
                      onChangeText={setComposeText}
                      multiline
                      maxLength={1000}
                    />
                    <View style={{ marginTop: 12 }}>
                      {renderTagChips(composeTags, toggleComposeTag)}
                    </View>
                    <View style={styles.replyActions}>
                      <Pressable onPress={() => setComposeFor(null)}>
                        <Text style={styles.cancelText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        style={styles.submitBtn}
                        disabled={submittingReview}
                        onPress={submitCompose}
                      >
                        {submittingReview ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Text style={styles.submitBtnText}>Submit review</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>

              {written.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Feather name="edit-3" size={28} color={theme.textSecondary} />
                  <Text style={styles.emptyText}>You haven't reviewed any hosts yet</Text>
                  <Text style={styles.emptySubtext}>Reviews you write about hosts will show up here.</Text>
                </View>
              ) : (
                written.map((r) => {
                  const isEditing = editingId === r.id;
                  return (
                    <View key={r.id} style={styles.reviewCard}>
                      <View style={styles.reviewHeader}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarInitial}>{initialsOf(r.host_name)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.reviewerName}>About {r.host_name || 'host'}</Text>
                          <Text style={styles.reviewDate}>{formatDate(r.created_at)}</Text>
                        </View>
                      </View>

                      {isEditing ? (
                        <View style={styles.composer}>
                          <View style={{ marginBottom: 10 }}>
                            {renderRatingPicker(editRating, setEditRating)}
                          </View>
                          <TextInput
                            style={styles.input}
                            placeholder="Update your review…"
                            placeholderTextColor={theme.textFaint}
                            value={editText}
                            onChangeText={setEditText}
                            multiline
                            maxLength={1000}
                          />
                          <View style={{ marginTop: 12 }}>
                            {renderTagChips(editTags, toggleEditTag)}
                          </View>
                          <View style={styles.replyActions}>
                            <Pressable onPress={() => setEditingId(null)}>
                              <Text style={styles.cancelText}>Cancel</Text>
                            </Pressable>
                            <Pressable
                              style={styles.submitBtn}
                              disabled={savingEdit}
                              onPress={() => saveEdit(r.id)}
                            >
                              {savingEdit ? (
                                <ActivityIndicator size="small" color="#fff" />
                              ) : (
                                <Text style={styles.submitBtnText}>Save changes</Text>
                              )}
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <>
                          <View style={{ marginBottom: 8 }}>{renderStars(r.rating)}</View>
                          {r.review_text ? <Text style={styles.reviewText}>{r.review_text}</Text> : null}
                          {r.tags && r.tags.length > 0 ? (
                            <View style={styles.tagsRow}>
                              {r.tags.map((t) => (
                                <View key={t} style={styles.tagPill}>
                                  <Text style={styles.tagPillText}>{t}</Text>
                                </View>
                              ))}
                            </View>
                          ) : null}
                          {r.host_reply ? (
                            <View style={styles.replyBox}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Text style={styles.replyLabel}>Host reply</Text>
                                <Pressable
                                  onPress={() => handleReportHostReply(r.id)}
                                  hitSlop={6}
                                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                                >
                                  <Feather name="flag" size={12} color={theme.textFaint} />
                                  <Text style={[styles.actionBtnText, { fontSize: 14 }]}>Report</Text>
                                </Pressable>
                              </View>
                              <Text style={styles.replyBoxText}>{r.host_reply}</Text>
                            </View>
                          ) : null}
                          <View style={styles.actionsRow}>
                            <Pressable style={styles.actionBtn} onPress={() => startEdit(r)}>
                              <Feather name="edit-2" size={14} color={ACCENT} />
                              <Text style={[styles.actionBtnText, { color: ACCENT }]}>Edit</Text>
                            </Pressable>
                            <Pressable style={styles.actionBtn} onPress={() => askDelete(r.id)}>
                              {deletingId === r.id ? (
                                <ActivityIndicator size="small" color={theme.textFaint} />
                              ) : (
                                <>
                                  <Feather name="trash-2" size={14} color={theme.textFaint} />
                                  <Text style={styles.actionBtnText}>Delete</Text>
                                </>
                              )}
                            </Pressable>
                          </View>
                        </>
                      )}
                    </View>
                  );
                })
              )}
            </>
          )
        )}

        <View style={{ height: 40 }} />
      </ScreenKeyboardAwareScrollView>
    </View>
  );
};

export default MyRenterReviewsScreen;

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: theme.surface2,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: theme.text, flex: 1, textAlign: 'center', marginHorizontal: 12 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 12 },
  loadingWrap: { paddingVertical: 40, alignItems: 'center' },

  tabs: {
    flexDirection: 'row',
    backgroundColor: theme.surface2,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 9 },
  tabActive: { backgroundColor: theme.background },
  tabText: { fontSize: 14, fontWeight: '600', color: theme.textMuted },
  tabTextActive: { color: ACCENT },

  summaryCard: { backgroundColor: theme.borderFaint, borderRadius: 16, padding: 18, marginBottom: 16 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avgRating: { fontSize: 40, fontWeight: '800', color: theme.text },
  reviewCountText: { fontSize: 14, color: theme.textMuted, marginTop: 4 },

  emptyCard: {
    backgroundColor: theme.borderFaint, borderRadius: 16, padding: 28,
    alignItems: 'center', gap: 6, marginBottom: 16,
  },
  emptyText: { fontSize: 15, fontWeight: '700', color: theme.text },
  emptySubtext: { fontSize: 14, color: theme.textMuted, textAlign: 'center' },

  reviewCard: { backgroundColor: theme.borderFaint, borderRadius: 14, padding: 16, marginBottom: 12 },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  avatar: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(62,207,142,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarInitial: { fontSize: 14, fontWeight: '700', color: ACCENT },
  reviewerName: { fontSize: 15, fontWeight: '600', color: theme.text },
  reviewDate: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  reviewText: { fontSize: 14, color: theme.text, lineHeight: 20, marginBottom: 10 },

  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  tagPill: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
    backgroundColor: 'rgba(62,207,142,0.12)', borderWidth: 1, borderColor: 'rgba(62,207,142,0.2)',
  },
  tagPillText: { fontSize: 14, color: ACCENT },

  replyBox: {
    marginTop: 4, padding: 12, borderRadius: 10,
    backgroundColor: 'rgba(62,207,142,0.08)', borderLeftWidth: 3, borderLeftColor: ACCENT,
    marginBottom: 10,
  },
  replyLabel: { fontSize: 14, fontWeight: '700', color: ACCENT, marginBottom: 4 },
  replyBoxText: { fontSize: 14, color: theme.text, lineHeight: 18 },

  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  actionBtnText: { fontSize: 14, color: theme.textFaint, fontWeight: '500' },

  replyInputWrap: { marginTop: 10 },
  input: {
    backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.surface3,
    borderRadius: 10, padding: 12, color: theme.text, fontSize: 14, minHeight: 70, maxHeight: 140,
    textAlignVertical: 'top',
  },
  replyActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14, marginTop: 10 },
  cancelText: { fontSize: 14, color: theme.textMuted, fontWeight: '500' },
  submitBtn: { backgroundColor: ACCENT, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10 },
  submitBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },

  eligibleCard: { backgroundColor: theme.borderFaint, borderRadius: 16, padding: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: theme.text, marginBottom: 4 },
  sectionSub: { fontSize: 14, color: theme.textMuted, marginBottom: 12, lineHeight: 18 },
  eligibleRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: theme.surface2,
  },
  basisBadge: {
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999,
    backgroundColor: 'rgba(62,207,142,0.15)',
  },
  basisBadgeText: { fontSize: 14, fontWeight: '700', color: ACCENT, letterSpacing: 0.3 },
  smallBtn: {
    backgroundColor: ACCENT, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9,
  },
  smallBtnOutline: {
    backgroundColor: 'transparent', borderWidth: 1, borderColor: ACCENT,
  },
  smallBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },

  composer: {
    marginTop: 14, padding: 14, borderRadius: 12,
    backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.surface3,
  },
  composerTitle: { fontSize: 15, fontWeight: '700', color: theme.text },
  tagChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
    backgroundColor: theme.background, borderWidth: 1, borderColor: theme.surface3,
  },
  tagChipActive: {
    borderColor: ACCENT, backgroundColor: 'rgba(62,207,142,0.12)',
  },
  tagChipText: { fontSize: 14, fontWeight: '600', color: theme.textMuted },
});
