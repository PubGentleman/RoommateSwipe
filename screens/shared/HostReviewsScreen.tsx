import React, { useState, useEffect, useCallback } from 'react';
import WebHostReviewsScreen from '../web/WebHostReviewsScreen';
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
  getHostReviews,
  getHostReviewSummary,
  submitHostReview,
  submitHostReviewReply,
  incrementHostReviewHelpful,
  getEligibleHostsToReview,
  HostReview,
  ReviewSummary,
  EligibleHostToReview,
  EligibleHostBasis,
  reportReview,
  getRenterReviewsWrittenByMe,
  getEligibleRentersToReview,
  submitRenterReview,
  RenterReviewWrittenByMe,
  EligibleRenterToReview,
  getReportedReviewIds,
} from '../../services/reviewService';
import { WriteReviewSheet } from '../../components/WriteReviewSheet';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Linking from 'expo-linking';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
interface HostReviewsScreenProps {
  hostId: string;
  hostName: string;
  onClose: () => void;
}

type Tab = 'received' | 'written';

export const HostReviewsScreen: React.FC<HostReviewsScreenProps> = ({ hostId,
  hostName,
  onClose }) => {
  if (Platform.OS === 'web') return <WebHostReviewsScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { alert: showAlert, confirm } = useConfirm();
  const insets = useSafeAreaInsets();
  const [reviews, setReviews] = useState<HostReview[]>([]);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [showWriteReview, setShowWriteReview] = useState(false);
  const [helpedIds, setHelpedIds] = useState<Set<string>>(new Set());
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [reportedReplyIds, setReportedReplyIds] = useState<Set<string>>(new Set());

  const isHost = user?.id === hostId;

  const [tab, setTab] = useState<Tab>('received');
  const [writtenLoading, setWrittenLoading] = useState(false);
  const [writtenReviews, setWrittenReviews] = useState<RenterReviewWrittenByMe[]>([]);
  const [eligibleRenters, setEligibleRenters] = useState<EligibleRenterToReview[]>([]);
  const [reviewTarget, setReviewTarget] = useState<EligibleRenterToReview | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [reviewData, summaryData] = await Promise.all([
      getHostReviews(hostId),
      getHostReviewSummary(hostId),
    ]);
    setReviews(reviewData);
    setSummary(summaryData);
    if (user?.id) {
      const myReplyReviewIds = reviewData
        .filter(r => r.reviewer_id === user.id && r.host_reply)
        .map(r => r.id);
      if (myReplyReviewIds.length > 0) {
        const reported = await getReportedReviewIds(user.id, 'host', myReplyReviewIds);
        setReportedReplyIds(reported);
      } else {
        setReportedReplyIds(new Set());
      }
    } else {
      setReportedReplyIds(new Set());
    }
    setLoading(false);
  }, [hostId, user?.id]);

  const loadWritten = useCallback(async () => {
    if (!isHost || !user?.id) return;
    setWrittenLoading(true);
    try {
      const [w, e] = await Promise.all([
        getRenterReviewsWrittenByMe(user.id),
        getEligibleRentersToReview(user.id),
      ]);
      setWrittenReviews(w);
      setEligibleRenters(e);
    } catch (err) {
      console.warn('[HostReviews] loadWritten failed:', err);
    } finally {
      setWrittenLoading(false);
    }
  }, [isHost, user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (isHost) loadWritten();
  }, [isHost, loadWritten]);

  const handleSubmitReview = async (data: { rating: number; reviewText: string; tags: string[] }) => {
    if (!user) return;
    const targetHostId = composeFor?.hostId ?? hostId;
    const result = await submitHostReview({
      hostId: targetHostId,
      reviewerId: user.id,
      rating: data.rating,
      reviewText: data.reviewText,
      tags: data.tags,
    });
    if (result.success) {
      setShowWriteReview(false);
      setComposeFor(null);
      await Promise.all([loadData(), loadEligibleHosts()]);
      await showAlert({ title: 'Review Submitted', message: 'Thank you for your review!' });
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit review.' });
    }
  };

  const handleSubmitTenantReview = async (data: { rating: number; reviewText: string; tags: string[] }) => {
    if (!user || !reviewTarget) return;
    const result = await submitRenterReview(
      user.id,
      reviewTarget.renterId,
      data.rating,
      data.reviewText || null,
      data.tags,
      reviewTarget.bookingId,
    );
    if (result.success) {
      setReviewTarget(null);
      await loadWritten();
      await showAlert({ title: 'Review Submitted', message: `Your review of ${reviewTarget.renterName} has been posted.` });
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
    await incrementHostReviewHelpful(reviewId);
  };

  const handleReportReview = async (reviewId: string, reason: string) => {
    if (!user) return;
    const result = await reportReview(reviewId, 'host', user.id, reason);
    if (result.success) {
      await showAlert({ title: 'Reported', message: 'Thank you for your report. We will review it.' });
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit report.' });
    }
  };

  const handleReportHostReply = async (reviewId: string) => {
    if (!user) return;
    if (reportedReplyIds.has(reviewId)) return;
    const ok = await confirm({
      title: 'Report Host Reply',
      message: 'Report this host reply as inappropriate?',
      confirmText: 'Report',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    const res = await reportReview(reviewId, 'host', user.id, 'Inappropriate host reply', 'Reported from mobile — host reply');
    const alreadyReported = res?.success === false && /already reported/i.test(res.error || '');
    if (res?.success !== false || alreadyReported) {
      setReportedReplyIds(prev => {
        const next = new Set(prev);
        next.add(reviewId);
        return next;
      });
      await showAlert({
        title: alreadyReported ? 'Already Reported' : 'Reported',
        message: alreadyReported
          ? "You've already reported this reply."
          : 'Thank you for your report. We will review it.',
      });
    } else {
      await showAlert({ title: 'Error', message: res?.error || 'Could not submit report.' });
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

  const handleAppealReview = (review: HostReview) => {
    const subject = encodeURIComponent('Review Appeal Request');
    const body = encodeURIComponent(
      `Hi Rhome Support,\n\nI'd like to appeal a review on my profile.\n\nReview ID: ${review.id}\nReviewer: ${review.reviewer_name || 'Anonymous'}\nRating: ${review.rating}/5\nDate: ${formatDate(review.created_at)}\nReview text: "${review.review_text || '(no text)'}"\n\nReason for appeal:\n[Please describe why this review should be removed]\n\nAccount email: ${user?.email}\n\nThank you.`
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
    const result = await submitHostReviewReply(reviewId, replyText.trim());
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
        <Feather name="star" size={12} color={'#111111'} />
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
  const [eligibleHosts, setEligibleHosts] = useState<EligibleHostToReview[]>([]);
  const [eligibilityChecked, setEligibilityChecked] = useState(false);
  const [composeFor, setComposeFor] = useState<EligibleHostToReview | null>(null);

  const loadEligibleHosts = useCallback(async () => {
    if (!user?.id || isHost) {
      setEligibleHosts([]);
      setEligibilityChecked(true);
      return;
    }
    try {
      const list = await getEligibleHostsToReview(user.id);
      setEligibleHosts(list);
    } catch {
      setEligibleHosts([]);
    } finally {
      setEligibilityChecked(true);
    }
  }, [user?.id, isHost]);

  useEffect(() => {
    loadEligibleHosts();
  }, [loadEligibleHosts]);

  const currentHostEligibility = eligibleHosts.find(h => h.hostId === hostId) || null;
  const otherEligibleHosts = eligibleHosts.filter(h => h.hostId !== hostId);
  const canWriteForCurrent =
    !!user && !isHost && !hasReviewed && eligibilityChecked && !!currentHostEligibility;

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Feather name="arrow-left" size={22} color={theme.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Host Reviews</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={'#111111'} />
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
        <Text style={styles.headerTitle} numberOfLines={1}>
          {isHost ? 'Reviews' : `Reviews for ${hostName}`}
        </Text>
        <View style={{ width: 22 }} />
      </View>

      {isHost ? (
        <View style={styles.tabsRow}>
          <Pressable
            style={[styles.tab, tab === 'received' ? styles.tabActive : null]}
            onPress={() => setTab('received')}
          >
            <Text style={[styles.tabText, tab === 'received' ? styles.tabTextActive : null]}>
              Received {reviews.length > 0 ? `· ${reviews.length}` : ''}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tab, tab === 'written' ? styles.tabActive : null]}
            onPress={() => setTab('written')}
          >
            <Text style={[styles.tabText, tab === 'written' ? styles.tabTextActive : null]}>
              Written by you {writtenReviews.length > 0 ? `· ${writtenReviews.length}` : ''}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {!isHost || tab === 'received' ? (
          <>
            <View style={styles.typeBanner}>
              <Feather name="user" size={14} color={'#111111'} />
              <Text style={styles.typeBannerText}>These reviews are about the host/agent, not a specific property</Text>
            </View>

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
                          color={star <= Math.round(summary.averageRating || 0) ? '#111111' : theme.surface3}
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
                <Feather name="user-check" size={32} color={theme.textSecondary} />
                <Text style={styles.emptyText}>No host reviews yet</Text>
                <Text style={styles.emptySubtext}>
                  {isHost
                    ? 'Reviews from past renters and tenants will appear here.'
                    : 'Be the first to share your experience with this host'}
                </Text>
              </View>
            )}

            {canWriteForCurrent && currentHostEligibility ? (
              <Pressable
                style={styles.writeBtn}
                onPress={() => { setComposeFor(currentHostEligibility); setShowWriteReview(true); }}
              >
                <Feather name="edit-3" size={16} color={'#111111'} />
                <Text style={styles.writeBtnText}>Review this Host</Text>
                <BasisBadge basis={currentHostEligibility.basis} />
              </Pressable>
            ) : null}

            {otherEligibleHosts.length > 0 ? (
              <View style={styles.otherEligibleCard}>
                <Text style={styles.otherEligibleTitle}>Other hosts you can review</Text>
                <Text style={styles.otherEligibleSub}>
                  From your past stays, accepted inquiries, and confirmed showings.
                </Text>
                <View style={{ gap: 10, marginTop: 12 }}>
                  {otherEligibleHosts.map(h => (
                    <View key={h.hostId} style={styles.eligibleRow}>
                      <View style={styles.eligibleAvatar}>
                        <Text style={styles.eligibleInitial}>
                          {(h.hostName || 'H').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.eligibleNameRow}>
                          <Text style={styles.eligibleName} numberOfLines={1}>{h.hostName}</Text>
                          <BasisBadge basis={h.basis} />
                        </View>
                        {h.listingTitle ? (
                          <Text style={styles.eligibleListing} numberOfLines={1}>
                            {basisLabel(h.basis)} {h.listingTitle}
                          </Text>
                        ) : (
                          <Text style={styles.eligibleListing} numberOfLines={1}>
                            {basisFallbackLabel(h.basis)}
                          </Text>
                        )}
                      </View>
                      <Pressable
                        style={styles.eligibleReviewBtn}
                        onPress={() => { setComposeFor(h); setShowWriteReview(true); }}
                      >
                        <Text style={styles.eligibleReviewBtnText}>Review</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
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
                        color={star <= review.rating ? '#111111' : theme.surface3}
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
                          <Feather name="thumbs-up" size={14} color={helpedIds.has(review.id) ? '#111111' : theme.textFaint} />
                          <Text style={[styles.helpfulText, helpedIds.has(review.id) ? { color: '#111111' } : null]}>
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
                      <View style={styles.hostReplyHeader}>
                        <Text style={styles.hostReplyLabel}>Host Reply</Text>
                        {user?.id && review.reviewer_id === user.id ? (
                          reportedReplyIds.has(review.id) ? (
                            <View style={styles.replyReportedBadge}>
                              <Feather name="check" size={11} color={theme.textFaint} />
                              <Text style={styles.replyReportedText}>Reported</Text>
                            </View>
                          ) : (
                            <Pressable
                              style={styles.reportReplyBtn}
                              onPress={() => handleReportHostReply(review.id)}
                              hitSlop={8}
                            >
                              <Feather name="flag" size={12} color={theme.textFaint} />
                              <Text style={styles.reportReplyText}>Report</Text>
                            </Pressable>
                          )
                        ) : null}
                      </View>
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
                        <Feather name="corner-down-right" size={14} color={'#111111'} />
                        <Text style={styles.addReplyText}>Reply to this review</Text>
                      </Pressable>
                    )
                  ) : null}
                </View>
              );
            })}
          </>
        ) : (
          <>
            <View style={[styles.typeBanner, { backgroundColor: 'rgba(62,207,142,0.1)', borderColor: 'rgba(62,207,142,0.2)' }]}>
              <Feather name="users" size={14} color={GREEN} />
              <Text style={[styles.typeBannerText, { color: GREEN }]}>Review past tenants who stayed at your listings</Text>
            </View>

            <View style={styles.pendingCard}>
              <Text style={styles.sectionTitle}>Pending tenant reviews</Text>
              <Text style={styles.sectionSub}>Share what it was like hosting these renters.</Text>
              {writtenLoading ? (
                <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                  <ActivityIndicator color={GREEN} />
                </View>
              ) : eligibleRenters.length === 0 ? (
                <View style={styles.miniEmpty}>
                  <Feather name="home" size={28} color={theme.textSecondary} />
                  <Text style={styles.miniEmptyText}>No pending reviews</Text>
                  <Text style={styles.miniEmptySub}>
                    Once a tenant completes a confirmed booking with you, they'll appear here for you to review.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 10, marginTop: 10 }}>
                  {eligibleRenters.map(r => (
                    <View key={r.renterId} style={styles.eligibleRow}>
                      <View style={[styles.reviewerAvatar, { backgroundColor: 'rgba(62,207,142,0.2)' }]}>
                        <Text style={[styles.reviewerInitial, { color: GREEN }]}>
                          {(r.renterName || 'U').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.reviewerName}>{r.renterName}</Text>
                        {r.listingTitle ? (
                          <Text style={styles.reviewDate}>Stayed at {r.listingTitle}</Text>
                        ) : null}
                      </View>
                      <Pressable
                        style={styles.reviewBtn}
                        onPress={() => setReviewTarget(r)}
                      >
                        <Feather name="edit-3" size={13} color={theme.background} />
                        <Text style={styles.reviewBtnText}>Review</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <Text style={[styles.sectionTitle, { marginTop: 8, marginBottom: 8 }]}>Reviews you've written</Text>
            {writtenLoading ? null : writtenReviews.length === 0 ? (
              <View style={styles.emptyCard}>
                <Feather name="edit-3" size={28} color={theme.textSecondary} />
                <Text style={styles.emptyText}>No reviews written yet</Text>
                <Text style={styles.emptySubtext}>Reviews you write about renters will appear here.</Text>
              </View>
            ) : (
              writtenReviews.map(review => {
                const initial = (review.renter_name || 'R').charAt(0).toUpperCase();
                return (
                  <View key={review.id} style={styles.reviewCard}>
                    <View style={styles.reviewHeader}>
                      <View style={[styles.reviewerAvatar, { backgroundColor: 'rgba(62,207,142,0.2)' }]}>
                        <Text style={[styles.reviewerInitial, { color: GREEN }]}>{initial}</Text>
                      </View>
                      <View style={styles.reviewerInfo}>
                        <Text style={styles.reviewerName}>About {review.renter_name || 'Renter'}</Text>
                        <Text style={styles.reviewDate}>{formatDate(review.created_at)}</Text>
                      </View>
                    </View>

                    <View style={styles.reviewStars}>
                      {[1, 2, 3, 4, 5].map(star => (
                        <Feather
                          key={star}
                          name="star"
                          size={14}
                          color={star <= review.rating ? GREEN : theme.surface3}
                        />
                      ))}
                    </View>

                    {review.review_text ? (
                      <Text style={styles.reviewText}>{review.review_text}</Text>
                    ) : null}

                    {review.tags && review.tags.length > 0 ? (
                      <View style={styles.reviewTags}>
                        {review.tags.map(tag => (
                          <View key={tag} style={[styles.reviewTagChip, { backgroundColor: 'rgba(62,207,142,0.12)', borderColor: 'rgba(62,207,142,0.2)' }]}>
                            <Text style={[styles.reviewTagText, { color: GREEN }]}>{tag}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}

                    {review.renter_reply ? (
                      <View style={[styles.hostReplyBox, { backgroundColor: 'rgba(62,207,142,0.08)', borderLeftColor: GREEN }]}>
                        <Text style={[styles.hostReplyLabel, { color: GREEN }]}>Renter Reply</Text>
                        <Text style={styles.hostReplyText}>{review.renter_reply}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      <WriteReviewSheet
        visible={showWriteReview}
        onClose={() => { setShowWriteReview(false); setComposeFor(null); }}
        onSubmit={handleSubmitReview}
        reviewType="host"
      />

      <WriteReviewSheet
        visible={!!reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSubmit={handleSubmitTenantReview}
        reviewType="renter"
      />
    </View>
  );
};

const ACCENT = '#111111';
const GREEN = '#3ECF8E';

function basisLabel(basis: EligibleHostBasis): string {
  if (basis === 'booking') return 'Stayed at';
  if (basis === 'showing') return 'Toured';
  return 'Inquiry accepted for';
}

function basisFallbackLabel(basis: EligibleHostBasis): string {
  if (basis === 'booking') return 'Past confirmed stay';
  if (basis === 'showing') return 'Confirmed showing';
  return 'Accepted inquiry';
}

function basisShortLabel(basis: EligibleHostBasis): string {
  if (basis === 'booking') return 'Stay';
  if (basis === 'showing') return 'Showing';
  return 'Inquiry';
}

const BasisBadge: React.FC<{ basis: EligibleHostBasis }> = ({ basis }) => {
  const palette =
    basis === 'booking'
      ? { bg: 'rgba(255,176,0,0.18)', border: 'rgba(255,176,0,0.45)', fg: ACCENT }
      : basis === 'showing'
      ? { bg: 'rgba(17,17,17,0.05)', border: 'rgba(17,17,17,0.16)', fg: '#5F6368' }
      : { bg: 'rgba(148,163,184,0.18)', border: 'rgba(148,163,184,0.4)', fg: '#94a3b8' };
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        borderWidth: 1,
        backgroundColor: palette.bg,
        borderColor: palette.border,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: '700', color: palette.fg, letterSpacing: 0.3 }}>
        {basisShortLabel(basis)}
      </Text>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: theme.surface2,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: theme.text, flex: 1, textAlign: 'center', marginHorizontal: 12 },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 16 },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface2,
    gap: 24,
  },
  tab: {
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: ACCENT },
  tabText: { fontSize: 14, color: theme.textMuted, fontWeight: '600' },
  tabTextActive: { color: ACCENT },
  typeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(255,176,0,0.1)', borderRadius: 12, padding: 12, marginBottom: 16,
    borderWidth: 1, borderColor: 'rgba(255,176,0,0.2)',
  },
  typeBannerText: { fontSize: 14, color: ACCENT, flex: 1, lineHeight: 17 },
  summaryCard: { backgroundColor: theme.borderFaint, borderRadius: 16, padding: 20, marginBottom: 16 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 },
  avgRating: { fontSize: 48, fontWeight: '800', color: theme.text },
  avgStars: { flexDirection: 'row', gap: 3, marginBottom: 4 },
  reviewCountText: { fontSize: 14, color: theme.textMuted },
  starBars: { gap: 6 },
  starBarRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  starBarLabel: { fontSize: 14, color: theme.textMuted, width: 12, textAlign: 'right' },
  starBarTrack: { flex: 1, height: 8, backgroundColor: theme.surface2, borderRadius: 4, overflow: 'hidden' },
  starBarFill: { height: '100%', backgroundColor: ACCENT, borderRadius: 4 },
  starBarCount: { fontSize: 14, color: theme.textFaint, width: 24, textAlign: 'right' },
  emptyCard: {
    backgroundColor: theme.borderFaint, borderRadius: 16, padding: 32,
    alignItems: 'center', gap: 8, marginBottom: 16,
  },
  emptyText: { fontSize: 16, fontWeight: '600', color: theme.textMuted },
  emptySubtext: { fontSize: 14, color: theme.textFaint, textAlign: 'center' },
  writeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, borderRadius: 14, borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.3)', backgroundColor: 'rgba(255,176,0,0.08)', marginBottom: 20,
  },
  writeBtnText: { fontSize: 15, fontWeight: '600', color: ACCENT },
  otherEligibleCard: {
    backgroundColor: theme.borderFaint, borderRadius: 14, padding: 14, marginBottom: 16,
  },
  otherEligibleTitle: { fontSize: 14, fontWeight: '700', color: theme.text },
  otherEligibleSub: { fontSize: 14, color: theme.textFaint, marginTop: 4, lineHeight: 16 },
  eligibleRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 10, borderRadius: 12, backgroundColor: theme.surface2,
    borderWidth: 1, borderColor: theme.surface3,
  },
  eligibleAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,176,0,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  eligibleInitial: { fontSize: 14, fontWeight: '700', color: ACCENT },
  eligibleNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eligibleName: { fontSize: 14, fontWeight: '600', color: theme.text, flexShrink: 1 },
  eligibleListing: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  eligibleReviewBtn: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
    backgroundColor: ACCENT,
  },
  eligibleReviewBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
  reviewCard: { backgroundColor: theme.borderFaint, borderRadius: 14, padding: 16, marginBottom: 12 },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  reviewerAvatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,176,0,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  reviewerInitial: { fontSize: 16, fontWeight: '700', color: ACCENT },
  reviewerInfo: { flex: 1 },
  reviewerName: { fontSize: 15, fontWeight: '600', color: theme.text },
  reviewDate: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  reviewStars: { flexDirection: 'row', gap: 3, marginBottom: 10 },
  reviewText: { fontSize: 14, color: theme.text, lineHeight: 20, marginBottom: 10 },
  reviewTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  reviewTagChip: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
    backgroundColor: 'rgba(255,176,0,0.12)', borderWidth: 1, borderColor: 'rgba(255,176,0,0.2)',
  },
  reviewTagText: { fontSize: 14, color: ACCENT },
  reviewActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  helpfulBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  helpfulBtnActive: {},
  helpfulText: { fontSize: 14, color: theme.textFaint },
  reportBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  reportText: { fontSize: 14, color: theme.textFaint },
  appealBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  appealText: { fontSize: 14, color: '#5F6368', fontWeight: '500' },
  hostReplyBox: {
    marginTop: 12, padding: 12, borderRadius: 10,
    backgroundColor: 'rgba(255,176,0,0.08)', borderLeftWidth: 3, borderLeftColor: ACCENT,
  },
  hostReplyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  hostReplyLabel: { fontSize: 14, fontWeight: '700', color: ACCENT },
  hostReplyText: { fontSize: 14, color: theme.text, lineHeight: 18 },
  reportReplyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2 },
  reportReplyText: { fontSize: 14, color: theme.textFaint, fontWeight: '600' },
  replyReportedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
    backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.surface3,
  },
  replyReportedText: { fontSize: 14, color: theme.textFaint, fontWeight: '700' },
  replyInputWrap: { marginTop: 10 },
  replyInput: {
    backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.surface3,
    borderRadius: 10, padding: 12, color: theme.text, fontSize: 14, minHeight: 60, maxHeight: 120,
  },
  replyActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginTop: 8 },
  replyCancelText: { fontSize: 14, color: theme.textMuted },
  replySendBtn: { backgroundColor: ACCENT, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  replySendText: { fontSize: 14, fontWeight: '600', color: theme.text },
  addReplyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingVertical: 4 },
  addReplyText: { fontSize: 14, color: ACCENT, fontWeight: '500' },
  pendingCard: {
    backgroundColor: theme.borderFaint, borderRadius: 16, padding: 16, marginBottom: 16,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: theme.text },
  sectionSub: { fontSize: 14, color: theme.textFaint, marginTop: 4 },
  miniEmpty: {
    paddingVertical: 24, alignItems: 'center', gap: 6,
  },
  miniEmptyText: { fontSize: 14, fontWeight: '600', color: theme.textMuted, marginTop: 8 },
  miniEmptySub: { fontSize: 14, color: theme.textFaint, textAlign: 'center', paddingHorizontal: 12 },
  reviewBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: GREEN, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
  },
  reviewBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
});
