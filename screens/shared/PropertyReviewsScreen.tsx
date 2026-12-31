import React, { useState, useEffect, useCallback } from 'react';
import WebPropertyReviewsScreen from '../web/WebPropertyReviewsScreen';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Platform,
} from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import {
  getReviewsForListing,
  getReviewSummary,
  submitReview,
  submitHostReply,
  incrementHelpful,
  checkReviewEligibility,
  PropertyReview,
  ReviewSummary,
  reportReview,
} from '../../services/reviewService';
import { WriteReviewSheet } from '../../components/WriteReviewSheet';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Linking from 'expo-linking';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
interface PropertyReviewsScreenProps {
  listingId: string;
  listingTitle: string;
  hostId: string;
  onClose: () => void;
}

export const PropertyReviewsScreen: React.FC<PropertyReviewsScreenProps> = ({ listingId,
  listingTitle,
  hostId,
  onClose }) => {
  if (Platform.OS === 'web') return <WebPropertyReviewsScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { alert: showAlert, confirm } = useConfirm();
  const insets = useSafeAreaInsets();
  const [reviews, setReviews] = useState<PropertyReview[]>([]);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [showWriteReview, setShowWriteReview] = useState(false);
  const [helpedIds, setHelpedIds] = useState<Set<string>>(new Set());
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const isHost = user?.id === hostId;

  const loadData = useCallback(async () => {
    setLoading(true);
    const [reviewData, summaryData] = await Promise.all([
      getReviewsForListing(listingId),
      getReviewSummary(listingId),
    ]);
    setReviews(reviewData);
    setSummary(summaryData);
    setLoading(false);
  }, [listingId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitReview = async (data: { rating: number; reviewText: string; tags: string[] }) => {
    if (!user) return;
    const result = await submitReview({
      listingId,
      reviewerId: user.id,
      rating: data.rating,
      reviewText: data.reviewText,
      tags: data.tags,
    });
    if (result.success) {
      setShowWriteReview(false);
      await loadData();
      await showAlert({ title: 'Review Submitted', message: 'Thank you for your review!' });
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit review.' });
    }
  };

  const handleHelpful = async (reviewId: string) => {
    if (helpedIds.has(reviewId)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setHelpedIds(prev => new Set([...prev, reviewId]));
    setReviews(prev =>
      prev.map(r => r.id === reviewId ? { ...r, helpful_count: r.helpful_count + 1 } : r)
    );
    await incrementHelpful(reviewId);
  };

  const handleReportReview = async (reviewId: string, reason: string) => {
    if (!user) return;
    const result = await reportReview(reviewId, 'property', user.id, reason);
    if (result.success) {
      await showAlert({ title: 'Reported', message: 'Thank you for your report. We will review it.' });
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit report.' });
    }
  };

  const showReportOptions = async (reviewId: string) => {
    const reasons = [
      { label: 'Fake Review', value: 'fake' },
      { label: 'Harassment', value: 'harassment' },
      { label: 'Inappropriate Content', value: 'inappropriate' },
      { label: 'Spam', value: 'spam' },
    ];
    for (const reason of reasons) {
      const ok = await confirm({
        title: 'Report Review',
        message: `Report this review as "${reason.label}"?`,
        confirmText: `Report as ${reason.label}`,
        cancelText: 'Other Reason',
        variant: 'danger',
      });
      if (ok) {
        await handleReportReview(reviewId, reason.value);
        return;
      }
    }
  };

  const handleAppealReview = (review: PropertyReview) => {
    const subject = encodeURIComponent('Review Appeal Request');
    const body = encodeURIComponent(
      `Hi Rhome Support,\n\nI'd like to appeal a review on my listing.\n\nListing: ${listingTitle}\nListing ID: ${listingId}\nReview ID: ${review.id}\nReviewer: ${review.reviewer_name || 'Anonymous'}\nRating: ${review.rating}/5\nDate: ${formatDate(review.created_at)}\nReview text: "${review.review_text || '(no text)'}"\n\nReason for appeal:\n[Please describe why this review should be removed]\n\nAccount email: ${user?.email}\n\nThank you.`
    );
    const url = `mailto:hello@rhomeapp.io?subject=${subject}&body=${body}`;
    if (Platform.OS === 'web') {
      window.open(url);
    } else {
      Linking.openURL(url);
    }
  };

  const handleSubmitHostReply = async (reviewId: string) => {
    if (!replyText.trim() || submittingReply) return;
    setSubmittingReply(true);
    const result = await submitHostReply(reviewId, replyText.trim());
    if (result.success) {
      setReplyingTo(null);
      setReplyText('');
      await loadData();
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit reply.' });
    }
    setSubmittingReply(false);
  };

  const renderStarBar = (star: number, count: number, maxCount: number) => {
    const fillPct = maxCount > 0 ? (count / maxCount) * 100 : 0;
    return (
      <View key={star} style={styles.starBarRow}>
        <Text style={styles.starBarLabel}>{star}</Text>
        <Feather name="star" size={12} color={palette.coral} />
        <View style={styles.starBarTrack}>
          <View style={[styles.starBarFill, { width: `${fillPct}%` }]} />
        </View>
        <Text style={styles.starBarCount}>{count}</Text>
      </View>
    );
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const maxStarCount = summary
    ? Math.max(...Object.values(summary.starBreakdown), 1)
    : 1;

  const hasReviewed = reviews.some(r => r.reviewer_id === user?.id);
  const [eligibleToReview, setEligibleToReview] = useState(false);
  const [eligibilityChecked, setEligibilityChecked] = useState(false);

  useEffect(() => {
    if (user?.id && listingId && !isHost) {
      checkReviewEligibility(user.id, listingId)
        .then(({ eligible }) => {
          setEligibleToReview(eligible);
          setEligibilityChecked(true);
        })
        .catch(() => {
          setEligibleToReview(false);
          setEligibilityChecked(true);
        });
    } else {
      setEligibleToReview(false);
      setEligibilityChecked(true);
    }
  }, [user?.id, listingId, isHost]);

  const canWrite = !!user && !isHost && !hasReviewed && eligibilityChecked && eligibleToReview;

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Feather name="arrow-left" size={22} color={theme.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Reviews</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={palette.coral} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={8}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>{listingTitle}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {summary && summary.reviewCount > 0 ? (
          <View style={styles.summaryCard}>
            <View style={styles.summaryTop}>
              {summary.reviewCount >= 3 ? (
<Text style={styles.avgRating}>{summary.averageRating?.toFixed(1)}</Text>
) : (
<Text style={[styles.reviewCountText, { flexShrink: 1, maxWidth: 150 }]} testID="reviews-not-enough">Not enough reviews for an average yet.</Text>
)}
              <View>
                {summary.reviewCount >= 3 ? (<View style={styles.avgStars}>
                  {[1, 2, 3, 4, 5].map(star => (
                    <Feather
                      key={star}
                      name="star"
                      size={18}
                      color={star <= Math.round(summary.averageRating || 0) ? palette.coral : theme.surface3}
                    />
                  ))}
                </View>) : null}
                <Text style={styles.reviewCountText}>{summary.reviewCount} review{summary.reviewCount !== 1 ? 's' : ''}</Text>
              </View>
            </View>
            <View style={styles.starBars}>
              {[5, 4, 3, 2, 1].map(star =>
                renderStarBar(star, summary.starBreakdown[star], maxStarCount)
              )}
            </View>
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Feather name="message-square" size={32} color={theme.textSecondary} />
            <Text style={styles.emptyText}>No reviews yet</Text>
            <Text style={styles.emptySubtext}>Be the first to share your experience</Text>
          </View>
        )}

        {canWrite ? (
          <Pressable style={styles.writeBtn} onPress={() => setShowWriteReview(true)}>
            <Feather name="edit-3" size={16} color={palette.coral} />
            <Text style={styles.writeBtnText}>Write a Review</Text>
          </Pressable>
        ) : null}

        {reviews.map(review => {
          const initial = (review.reviewer_name || 'U').charAt(0).toUpperCase();
          return (
            <View key={review.id} style={styles.reviewCard}>
              <View style={styles.reviewHeader}>
                <View style={styles.reviewerAvatar}>
                  <Text style={styles.reviewerInitial}>{initial}</Text>
                </View>
                <View style={styles.reviewerInfo}>
                  <Text style={styles.reviewerName}>{review.reviewer_name || 'Anonymous'}</Text>
                  <Text style={styles.reviewDate}>{formatDate(review.created_at)}</Text>
                </View>
              </View>

              <View style={styles.reviewStars}>
                {[1, 2, 3, 4, 5].map(star => (
                  <Feather
                    key={star}
                    name="star"
                    size={14}
                    color={star <= review.rating ? palette.coral : theme.surface3}
                  />
                ))}
              </View>

              {review.review_text ? (
                <Text style={styles.reviewText}>{review.review_text}</Text>
              ) : null}

              {review.tags && review.tags.length > 0 ? (
                <View style={styles.reviewTags}>
                  {review.tags.map(tag => (
                    <View key={tag} style={styles.reviewTagChip}>
                      <Text style={styles.reviewTagText}>{tag}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <View style={styles.reviewActions}>
                {isHost ? (
                  <Pressable style={styles.appealBtn} onPress={() => handleAppealReview(review)}>
                    <Feather name="alert-circle" size={14} color="#5F6368" />
                    <Text style={styles.appealText}>Appeal Review</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      style={[styles.helpfulBtn, helpedIds.has(review.id) ? styles.helpfulBtnActive : null]}
                      onPress={() => handleHelpful(review.id)}
                    >
                      <Feather name="thumbs-up" size={14} color={helpedIds.has(review.id) ? palette.coral : theme.textFaint} />
                      <Text style={[styles.helpfulText, helpedIds.has(review.id) ? { color: palette.coral } : null]}>
                        Helpful{review.helpful_count > 0 ? ` (${review.helpful_count})` : ''}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.reportBtn} onPress={() => showReportOptions(review.id)}>
                      <Feather name="flag" size={14} color={theme.textFaint} />
                      <Text style={styles.reportText}>Report</Text>
                    </Pressable>
                  </>
                )}
              </View>

              {review.host_reply ? (
                <View style={styles.hostReplyBox}>
                  <Text style={styles.hostReplyLabel}>Host Reply</Text>
                  <Text style={styles.hostReplyText}>{review.host_reply}</Text>
                </View>
              ) : null}

              {isHost && !review.host_reply ? (
                replyingTo === review.id ? (
                  <View style={styles.replyInputWrap}>
                    <TextInput
                      style={styles.replyInput}
                      placeholder="Write your reply..."
                      placeholderTextColor={theme.textFaint}
                      value={replyText}
                      onChangeText={setReplyText}
                      multiline
                      maxLength={500}
                    />
                    <View style={styles.replyActions}>
                      <Pressable onPress={() => { setReplyingTo(null); setReplyText(''); }}>
                        <Text style={styles.replyCancelText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.replySendBtn, !replyText.trim() ? { opacity: 0.4 } : null]}
                        onPress={() => handleSubmitHostReply(review.id)}
                        disabled={!replyText.trim() || submittingReply}
                      >
                        {submittingReply ? (
                          <ActivityIndicator size="small" color={theme.text} />
                        ) : (
                          <Text style={styles.replySendText}>Reply</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable style={styles.addReplyBtn} onPress={() => setReplyingTo(review.id)}>
                    <Feather name="corner-down-right" size={14} color={palette.coral} />
                    <Text style={styles.addReplyText}>Reply to this review</Text>
                  </Pressable>
                )
              ) : null}
            </View>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>

      <WriteReviewSheet
        visible={showWriteReview}
        onClose={() => setShowWriteReview(false)}
        onSubmit={handleSubmitReview}
      />
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface2,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.text,
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 12,
  },
  loadingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    padding: 16,
  },
  summaryCard: {
    backgroundColor: theme.borderFaint,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 16,
  },
  avgRating: {
    fontSize: 48,
    fontWeight: '800',
    color: theme.text,
  },
  avgStars: {
    flexDirection: 'row',
    gap: 3,
    marginBottom: 4,
  },
  reviewCountText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  starBars: {
    gap: 6,
  },
  starBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  starBarLabel: {
    fontSize: 14,
    color: theme.textMuted,
    width: 12,
    textAlign: 'right',
  },
  starBarTrack: {
    flex: 1,
    height: 8,
    backgroundColor: theme.surface2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  starBarFill: {
    height: '100%',
    backgroundColor: palette.coral,
    borderRadius: 4,
  },
  starBarCount: {
    fontSize: 14,
    color: theme.textFaint,
    width: 24,
    textAlign: 'right',
  },
  emptyCard: {
    backgroundColor: theme.borderFaint,
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.textMuted,
  },
  emptySubtext: {
    fontSize: 14,
    color: theme.textFaint,
  },
  writeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
    backgroundColor: 'rgba(255,107,91,0.08)',
    marginBottom: 20,
  },
  writeBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: palette.coral,
  },
  reviewCard: {
    backgroundColor: theme.borderFaint,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  reviewerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,107,91,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewerInitial: {
    fontSize: 16,
    fontWeight: '700',
    color: palette.coral,
  },
  reviewerInfo: {
    flex: 1,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  reviewDate: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 2,
  },
  reviewStars: {
    flexDirection: 'row',
    gap: 3,
    marginBottom: 10,
  },
  reviewText: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.text,
    marginBottom: 10,
  },
  reviewTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  reviewTagChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: theme.surface2,
  },
  reviewTagText: {
    fontSize: 14,
    color: theme.textMuted,
    fontWeight: '500',
  },
  reviewActions: {
    flexDirection: 'row',
    gap: 16,
  },
  helpfulBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  helpfulBtnActive: {
    opacity: 1,
  },
  helpfulText: {
    fontSize: 14,
    color: theme.textFaint,
  },
  reportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  reportText: {
    fontSize: 14,
    color: theme.textFaint,
  },
  appealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  appealText: {
    fontSize: 14,
    color: '#5F6368',
    fontWeight: '500',
  },
  hostReplyBox: {
    marginTop: 12,
    borderLeftWidth: 3,
    borderLeftColor: palette.coral,
    paddingLeft: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,107,91,0.05)',
    borderRadius: 8,
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  hostReplyLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  hostReplyText: {
    fontSize: 14,
    lineHeight: 18,
    color: theme.text,
  },
  addReplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 4,
  },
  addReplyText: {
    fontSize: 14,
    color: palette.coral,
    fontWeight: '500',
  },
  replyInputWrap: {
    marginTop: 12,
    gap: 8,
  },
  replyInput: {
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 12,
    padding: 12,
    color: theme.text,
    fontSize: 14,
    minHeight: 60,
    maxHeight: 120,
  },
  replyActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    alignItems: 'center',
  },
  replyCancelText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  replySendBtn: {
    backgroundColor: palette.coral,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  replySendText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
});
