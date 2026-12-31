import { PAID_BOOST_PACKS_NOTE } from '../../constants/boostVsSuperCopy';
import { BOOST_EXPLAINER_LISTING } from '../../constants/boostVsSuperCopy';
import { BoostedBadge } from '../../components/boost/BoostKit';
import React, { useState, useEffect } from 'react';
import WebListingBoostScreen from '../web/WebListingBoostScreen';
import { View, StyleSheet, Pressable, Text, ScrollView, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { Property, HostSubscriptionData, ListingBoost, BoostCredits } from '../../types/models';
import { BOOST_OPTIONS, BOOST_PACKS, isListingBoosted, getBoostTimeRemaining, isFreePlan } from '../../utils/hostPricing';
import { getListing } from '../../services/listingService';
import { getPlanLimits, type HostPlan } from '../../constants/planLimits';
import { getImpressionStats, getBoostComparison } from '../../services/boostImpressionService';
import { activateListingBoost, getMyBoostBalance, getActiveBoostCount, maxSimultaneousBoosts, canPurchaseBoost } from '../../services/listingBoostService';
import { listingBoostFromRow } from '../../services/listingService';
import { BOOST_TIERS, type BoostType } from '../../supabase/functions/_shared/boosts.ts';
import { createErrorHandler } from '../../utils/errorLogger';
import { useTheme } from '@/hooks/useTheme';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const AMBER_PI = palette.amber;
const GOLD = '#ffd700';
const ROOMDR_AMBER_PI = '#7B5EA7';
const GREEN = '#22c55e';
const BLUE = '#60a5fa';

const CREDIT_COLORS: Record<string, string> = {
  quick: BLUE,
  standard: AMBER_PI,
  extended: GREEN,
};

const BOOST_TYPE_MAP: Record<string, 'quick' | 'standard' | 'extended'> = {
  quick: 'quick',
  standard: 'standard',
  extended: 'extended',
};

export const ListingBoostScreen = () => {
  const paidBoostsLive = useMonetizationFlags().listingBoostLive;
  if (Platform.OS === 'web') return <WebListingBoostScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { user, getHostPlan } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const listingId = route.params?.listingId;

  const [listing, setListing] = useState<Property | null>(null);
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [activeBoostCount, setActiveBoostCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [boostCredits, setBoostCredits] = useState<BoostCredits>({ quick: 0, standard: 0, extended: 0 });

  useEffect(() => {
    if (!user) return;
    const loadData = async () => {
      let found: Property | null = null;
      try {
        const supaListing = await getListing(listingId);
        if (supaListing) {
          found = {
            id: supaListing.id,
            title: supaListing.title || '',
            description: supaListing.description || '',
            price: supaListing.rent || 0,
            bedrooms: supaListing.bedrooms || 1,
            bathrooms: supaListing.bathrooms || 1,
            sqft: supaListing.sqft || 0,
            propertyType: supaListing.property_type || 'lease',
            roomType: supaListing.room_type || 'entire',
            city: supaListing.city || '',
            state: supaListing.state || '',
            neighborhood: supaListing.neighborhood,
            address: supaListing.address || '',
            photos: supaListing.photos || [],
            amenities: supaListing.amenities || [],
            available: true,
            hostId: supaListing.host_id || user.id,
            hostName: user.name,
            listingBoost: listingBoostFromRow(supaListing),   // real columns, server-written
          };
        }
      } catch {}
      if (!found) {
        const props = await StorageService.getProperties();
        found = props.find(p => p.id === listingId) || null;
      }
      if (found) setListing(found);
      const sub = await StorageService.getHostSubscription(user.id);
      // Credits and free boosts come from the server, not local storage.
      const bal = await getMyBoostBalance();
      setHostSub({ ...sub, freeBoostsRemaining: bal.freeBoostsRemaining, freeBoostDuration: '24h' });
      setBoostCredits({ quick: bal.quick, standard: bal.standard, extended: bal.extended });
      const boostCount = await getActiveBoostCount(user.id);
      setActiveBoostCount(boostCount);
    };
    loadData();
  }, [user, listingId]);

  const isAgent = user?.hostType === 'agent';
  const isCompany = user?.hostType === 'company';
  const hostPlan = getHostPlan() as HostPlan;
  const planLimits = getPlanLimits(hostPlan);
  // Any host can buy boosts (Errol, Dec 7 2026) — no paid-plan gate.
  const canBuy = canPurchaseBoost(user as any);
  // Plans with no boost allowance (free) buy one boost at a time.
  const canPayPerBoost = planLimits.simultaneousBoosts === 0;
  void isAgent;

  const isBoosted = listing ? isListingBoosted(listing) : false;
  const maxSimultaneous = maxSimultaneousBoosts(hostPlan);
  const boostsExcludingThis = isBoosted ? activeBoostCount - 1 : activeBoostCount;
  const hasReachedBoostLimit = maxSimultaneous > 0 && boostsExcludingThis >= maxSimultaneous;
  const hasFreeBoosts = hostSub && hostSub.freeBoostsRemaining > 0;
  const hasAnyCredits = boostCredits.quick > 0 || boostCredits.standard > 0 || boostCredits.extended > 0;

  if (!canBuy) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <AppHeader title="Boost this listing" mode="back" role="host" />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
          <Feather name="info" size={40} color={AMBER_PI} />
          <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text, marginTop: 16, textAlign: 'center' }}>Boosts are for host accounts</Text>
          <Text style={{ fontSize: 14, color: theme.textFaint, marginTop: 8, textAlign: 'center', lineHeight: 20 }}>
            Switch to your host account to boost a listing.
          </Text>
        </View>
      </View>
    );
  }

  const limitAlert = () => showAlert({ title: 'Boost Limit Reached', message: `Your ${planLimits.label} plan allows up to ${maxSimultaneous} simultaneous boost${maxSimultaneous !== 1 ? 's' : ''}. Upgrade your plan for more.`, variant: 'warning' });

  /** Server-side, atomic: spends the credit / free boost and boosts the listing (activate_listing_boost RPC). */
  const runServerBoost = async (type: BoostType, source: 'credit' | 'free') => {
    if (!listing) return;
    const r = await activateListingBoost(listing.id, type, source);
    if (!r.ok) { await showAlert({ title: 'Boost not applied', message: r.message, variant: 'warning' }); return; }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (source === 'credit') setBoostCredits((c) => ({ ...c, [type]: r.creditsRemaining }));
    else setHostSub((h) => (h ? { ...h, freeBoostsRemaining: r.freeBoostsRemaining } : h));
    const tier = BOOST_TIERS[type];
    await showAlert({
      title: 'Boost Applied!',
      message: tier.includesFeaturedBadge
        ? `Your listing is at the top of renter search with a Featured badge for ${tier.durationText}.`
        : `Your listing is at the top of renter search for ${tier.durationText}.`,
      variant: 'success',
    });
    navigation.goBack();
  };

  const applyBoost = async (optionId: string, useFree: boolean) => {
    if (!user || !listing || !hostSub) return;
    if (hasReachedBoostLimit) { await limitAlert(); return; }
    const option = BOOST_OPTIONS.find(o => o.id === optionId);
    if (!option) return;

    if (useFree) {
      const confirmed = await confirm({
        title: 'Use Free Boost',
        message: `Apply your free ${BOOST_TIERS.quick.label} to "${listing.title}"?`,
        confirmText: 'Apply',
        variant: 'info',
      });
      if (confirmed) await runServerBoost('quick', 'free');
      return;
    }
    // In-app payment for boosts isn't built yet (no fake/mock activation any more). Checkout runs on the web.
    await showAlert({
      title: 'Coming soon in the app',
      // No outside-purchase pointer in the iOS app (host listings audit Wave 1 item 10). Free boosts and credits still work here.
      message: 'Paid boosts are not available in the app yet. You can use your free boosts and any boost credits on your account here.',
      variant: 'info',
    });
  };

  const useCredit = async (boostType: 'quick' | 'standard' | 'extended') => {
    if (!user || !listing || !hostSub) return;
    if (boostCredits[boostType] <= 0) return;
    if (hasReachedBoostLimit) { await limitAlert(); return; }
    const tier = BOOST_TIERS[boostType];
    const confirmed = await confirm({
      title: 'Use Boost Credit',
      message: `Use 1 ${tier.label} credit on "${listing.title}"? You have ${boostCredits[boostType]} credit${boostCredits[boostType] !== 1 ? 's' : ''} remaining.`,
      confirmText: 'Use Credit',
      variant: 'info',
    });
    if (!confirmed) return;
    await runServerBoost(boostType, 'credit');
  };

  const purchaseBoostPack = async (_packId: string) => {
    // Packs are sold only through Stripe Checkout on the web; the webhook adds the credits on the server.
    await showAlert({ title: 'Coming soon in the app', message: PAID_BOOST_PACKS_NOTE + ' Any boost credits on your account show up here.', variant: 'info' });
  };

  if (!listing || !hostSub) return null;

  const renderCreditsBar = () => {
    if (!hasAnyCredits) return null;
    return (
      <View style={styles.creditsSection}>
        <Text style={styles.creditsSectionTitle}>Your Boost Credits</Text>
        <View style={styles.creditsRow}>
          {(['quick', 'standard', 'extended'] as const).map(type => (
            <View key={type} style={[styles.creditCard, { borderTopColor: CREDIT_COLORS[type] }]}>
              <Text style={[styles.creditCount, { color: CREDIT_COLORS[type] }]}>{boostCredits[type]}</Text>
              <Text style={styles.creditLabel}>{type.charAt(0).toUpperCase() + type.slice(1)}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderBoostPackSection = () => {
    const tiers: { key: 'quick' | 'standard' | 'extended'; label: string; duration: string }[] = [
      { key: 'quick', label: 'Quick Boosts', duration: BOOST_TIERS.quick.durationText },
      { key: 'standard', label: 'Standard Boosts', duration: BOOST_TIERS.standard.durationText },
      { key: 'extended', label: 'Extended Boosts', duration: BOOST_TIERS.extended.durationText },
    ];

    return (
      <View style={styles.bulkSection}>
        <View style={styles.bulkDivider} />
        <Text style={styles.bulkTitle}>{paidBoostsLive ? 'Buy Boost Packs' : 'Boost Packs — Coming soon'}</Text>
        <Text style={styles.bulkSubtitle}>Save up to 50% when you buy in bulk</Text>
        {!paidBoostsLive ? <Text testID="paid-boost-packs-note" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', marginBottom: 8 }}>{PAID_BOOST_PACKS_NOTE}</Text> : null}

        {tiers.map(tier => (
          <View key={tier.key} style={styles.bulkTierSection}>
            <Text style={styles.bulkTierLabel}>{tier.label} ({tier.duration})</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bulkPacksRow}>
              {BOOST_PACKS[tier.key].filter(p => p.quantity > 1).map(pack => (
                <Pressable key={pack.id} style={styles.bulkPackCard} onPress={() => purchaseBoostPack(pack.id)}>
                  {pack.badge ? (
                    <View style={[styles.packBadge, { backgroundColor: pack.badge === 'Best Value' ? ACCENT : GREEN }]}>
                      <Text style={styles.packBadgeText}>{pack.badge}</Text>
                    </View>
                  ) : null}
                  <Text style={styles.packSize}>{pack.quantity}-Pack</Text>
                  <Text style={styles.packPrice}>${pack.totalPrice.toFixed(2)}</Text>
                  <Text style={styles.packPerUnit}>${pack.pricePerBoost.toFixed(2)}/ea</Text>
                  {pack.discount > 0 ? (
                    <Text style={styles.packDiscount}>-{pack.discount}%</Text>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader title="Boost this listing" mode="back" role="host" />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text testID="listing-boost-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', marginBottom: 12 }}>{BOOST_EXPLAINER_LISTING}</Text>
        <View style={styles.listingInfo}>
          <View style={styles.listingIcon}>
            <Feather name="home" size={20} color={ACCENT} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.listingTitle} numberOfLines={1}>{listing.title}</Text>
            <Text style={styles.listingAddress} numberOfLines={1}>
              {listing.neighborhood ? `${listing.neighborhood}, ` : ''}{listing.city}
            </Text>
          </View>
        </View>

        {isBoosted && listing.listingBoost ? (
          <View style={styles.activeBoostCard}>
            <LinearGradient colors={[AMBER_PI, palette.amber]} style={styles.activeBoostGradient}>
              <BoostedBadge msLeft={new Date(listing.listingBoost.expiresAt).getTime() - Date.now()} />
              <Text style={styles.activeBoostTitle}>
                {listing.listingBoost.includesFeaturedBadge ? 'Featured Boost Active' : 'Boost Active'}
              </Text>
              <Text style={styles.activeBoostExpiry}>
                {getBoostTimeRemaining(listing.listingBoost)}
              </Text>
              {listing.listingBoost.includesFeaturedBadge ? (
                <View style={styles.activeBoostBadgeRow}>
                  <Text style={styles.activeBoostBadgeText}>Featured badge is showing on your listing</Text>
                </View>
              ) : null}
              {listing.listingBoost.includesAnalytics ? (
                <View style={styles.activeBoostBadgeRow}>
                  <Feather name="bar-chart-2" size={12} color="#3b82f6" />
                  <Text style={styles.activeBoostBadgeText}>Impression tracking active</Text>
                </View>
              ) : null}
              {listing.listingBoost.includesTopPicks ? (
                <View style={styles.activeBoostBadgeRow}>
                  <Feather name="award" size={12} color="#22c55e" />
                  <Text style={styles.activeBoostBadgeText}>Appearing in Top Picks section</Text>
                </View>
              ) : null}
            </LinearGradient>
          </View>
        ) : null}

        {listing.listingBoost?.includesAnalytics && listing.listingBoost?.startedAt ? (
          <BoostAnalyticsCard listing={listing} isBoosted={isBoosted} />
        ) : null}

        {hasReachedBoostLimit ? (
          <View style={styles.warningCard}>
            <Feather name="alert-circle" size={16} color={GOLD} />
            <Text style={styles.warningText}>
              {maxSimultaneous === -1
                ? 'Unlimited simultaneous boosts available.'
                : `You have reached your ${maxSimultaneous} simultaneous boost limit. Upgrade your plan for more.`}
            </Text>
          </View>
        ) : null}

        {!isBoosted && hasFreeBoosts ? (
          <Pressable
            style={styles.freeBoostBanner}
            onPress={() => {
              const freeOption = BOOST_OPTIONS.find(o => o.duration === hostSub.freeBoostDuration);
              if (freeOption) applyBoost(freeOption.id, true);
            }}
          >
            <LinearGradient colors={['rgba(255,176,0,0.15)', 'rgba(255,176,0,0.05)']} style={styles.freeBoostGradient}>
              <View style={styles.freeBoostContent}>
                <View style={styles.freeBoostIcon}>
                  <Feather name="gift" size={18} color={AMBER_PI} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.freeBoostTitle}>Use Free Boost</Text>
                  <Text style={styles.freeBoostSub}>
                    {hostSub.freeBoostsRemaining} free {hostSub.freeBoostDuration} boost{hostSub.freeBoostsRemaining > 1 ? 's' : ''} remaining
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={AMBER_PI} />
              </View>
            </LinearGradient>
          </Pressable>
        ) : null}

        {canPayPerBoost && !isBoosted ? (
          <View style={styles.payPerBoostBanner}>
            <LinearGradient colors={['rgba(255,176,0,0.12)', 'rgba(255,176,0,0.04)']} style={styles.payPerBoostGradient}>
              <View style={styles.payPerBoostContent}>
                <View style={styles.payPerBoostIcon}>
                  <Feather name="trending-up" size={16} color={AMBER_PI} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.payPerBoostTitle}>Pay-Per-Boost</Text>
                  <Text style={styles.payPerBoostSub}>
                    Purchase individual boosts without a subscription. 1 active boost at a time.
                  </Text>
                </View>
              </View>
              <View style={styles.payPerBoostUpgrade}>
                <Feather name="arrow-up" size={11} color={theme.textFaint} />
                <Text style={styles.payPerBoostUpgradeText}>
                  Upgrade for more simultaneous boosts and free monthly boosts
                </Text>
              </View>
            </LinearGradient>
          </View>
        ) : null}

        {renderCreditsBar()}

        {!isBoosted ? (
          <View style={styles.optionsSection}>
            <Text style={styles.sectionTitle}>Boost Options</Text>
            {BOOST_OPTIONS.map(option => {
              const isSelected = selectedId === option.id;
              const creditType = BOOST_TYPE_MAP[option.id];
              const creditCount = creditType ? boostCredits[creditType] : 0;
              return (
                <Pressable
                  key={option.id}
                  style={[
                    styles.optionCard,
                    isSelected ? { borderColor: AMBER_PI, borderWidth: 2 } : null,
                    option.highlight ? { borderColor: 'rgba(255,176,0,0.3)', borderWidth: 1.5 } : null,
                    hasReachedBoostLimit ? { opacity: 0.5 } : null,
                  ]}
                  onPress={() => {
                    if (hasReachedBoostLimit) return;
                    setSelectedId(option.id);
                  }}
                >
                  {option.highlight ? (
                    <View style={styles.bestValueBadge}>
                      <Text style={styles.bestValueText}>Best Value</Text>
                    </View>
                  ) : null}

                  <View style={styles.optionTopRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optionLabel}>{option.label}</Text>
                      <View style={styles.durationChip}>
                        <Text style={styles.durationChipText}>
                          {option.duration.toUpperCase().replace('H', ' HRS').replace('D', ' DAYS')}
                        </Text>
                      </View>
                      {option.popularBadge ? (
                        <View style={[
                          styles.popularBadge,
                          { backgroundColor: option.highlight ? palette.coral : '#22C55E' }
                        ]}>
                          <Text style={styles.popularBadgeText}>{option.popularBadge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.optionPrice, isSelected ? { color: AMBER_PI } : null]}>
                      ${option.price}
                    </Text>
                  </View>

                  <Text style={styles.optionDesc}>{option.description}</Text>

                  <View style={styles.optionPerks}>
                    <View style={styles.perkRow}>
                      <Feather name="map-pin" size={12} color={ROOMDR_AMBER_PI} />
                      <Text style={styles.perkText}>Top placement in search</Text>
                    </View>
                    {option.includesFeaturedBadge ? (
                      <View style={styles.perkRow}>
                        <Text style={[styles.perkText, { color: GOLD }]}>Featured badge on listing card</Text>
                      </View>
                    ) : (
                      <View style={styles.perkRow}>
                        <Feather name="trending-up" size={12} color={BLUE} />
                        <Text style={[styles.perkText, { color: BLUE }]}>Blue BOOSTED badge on listing</Text>
                      </View>
                    )}
                    {option.includesTopPicks ? (
                      <View style={styles.perkRow}>
                        <Feather name="award" size={12} color="#22c55e" />
                        <Text style={[styles.perkText, { color: '#22c55e' }]}>Top Picks section placement</Text>
                      </View>
                    ) : null}
                    {option.includesAnalytics ? (
                      <View style={styles.perkRow}>
                        <Feather name="bar-chart-2" size={12} color="#3b82f6" />
                        <Text style={[styles.perkText, { color: '#3b82f6' }]}>
                          {option.id === 'extended' ? 'Full analytics dashboard' : 'Impression tracking'}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.previewSection}>
                    <Text style={styles.previewTitle}>What renters see</Text>
                    <View style={styles.previewContent}>
                      {option.id === 'quick' ? (
                        <View style={styles.previewItems}>
                          <View style={styles.previewItem}>
                            <View style={[styles.previewBadge, { backgroundColor: '#3b82f6' }]}>
                              <Feather name="trending-up" size={8} color={theme.text} />
                              <Text style={[styles.previewBadgeText, { color: theme.text }]}>BOOSTED</Text>
                            </View>
                            <Text style={styles.previewItemLabel}>Blue badge on card</Text>
                          </View>
                          <View style={styles.previewItem}>
                            <Feather name="arrow-up" size={12} color={BLUE} />
                            <Text style={styles.previewItemLabel}>Higher search ranking</Text>
                          </View>
                        </View>
                      ) : option.id === 'standard' ? (
                        <View style={styles.previewItems}>
                          <View style={styles.previewItem}>
                            <View style={[styles.previewBadge, { backgroundColor: '#F2F3F5' }]}>
                              <Text style={[styles.previewBadgeText, { color: '#111111' }]}>Featured</Text>
                            </View>
                            <Text style={styles.previewItemLabel}>Featured label on card</Text>
                          </View>
                          <View style={styles.previewItem}>
                            <Feather name="trending-up" size={12} color={BLUE} />
                            <Text style={styles.previewItemLabel}>Boosted Listings carousel</Text>
                          </View>
                        </View>
                      ) : (
                        <View style={styles.previewItems}>
                          <View style={styles.previewItem}>
                            <View style={[styles.previewBadge, { backgroundColor: '#f5c518' }]}>
                              <Text style={[styles.previewBadgeText, { color: '#1a1200' }]}>FEATURED</Text>
                            </View>
                            <Text style={styles.previewItemLabel}>Gold badge on card</Text>
                          </View>
                          <View style={styles.previewItem}>
                            <Feather name="trending-up" size={12} color={BLUE} />
                            <Text style={styles.previewItemLabel}>Boosted Listings carousel</Text>
                          </View>
                          <View style={styles.previewItem}>
                            <Feather name="award" size={12} color={AMBER_PI} />
                            <Text style={styles.previewItemLabel}>Top Picks section</Text>
                          </View>
                        </View>
                      )}
                    </View>
                  </View>

                  {creditCount > 0 && !hasReachedBoostLimit ? (
                    <Pressable
                      style={styles.useCreditBtn}
                      onPress={() => useCredit(creditType)}
                    >
                      <Text style={styles.useCreditText}>Use Credit ({creditCount} left)</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}

            {selectedId && !hasReachedBoostLimit ? (
              <Pressable onPress={() => applyBoost(selectedId, false)}>
                <LinearGradient colors={['#FF5A4A', '#FF5A4A']} style={styles.purchaseBtn}>
                  <Feather name="trending-up" size={16} color={theme.text} />
                  <Text style={styles.purchaseBtnText}>
                    {paidBoostsLive
                      ? `Purchase ${BOOST_OPTIONS.find(o => o.id === selectedId)?.label} — $${BOOST_OPTIONS.find(o => o.id === selectedId)?.price}`
                      : PAID_BOOST_PACKS_NOTE}
                  </Text>
                </LinearGradient>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.explainerBox}>
          <View style={styles.explainerHeader}>
            <Feather name="info" size={14} color={theme.textFaint} />
            <Text style={styles.explainerTitle}>What's included?</Text>
          </View>
          <Text style={styles.explainerText}>
            Quick Boost = higher ranking in search results.
          </Text>
          <Text style={styles.explainerText}>
            Standard = Featured badge + impression tracking so you can see how many renters viewed your listing.
          </Text>
          <Text style={styles.explainerText}>
            Extended = everything in Standard + Top Picks section placement + full analytics dashboard.
          </Text>
        </View>

        {renderBoostPackSection()}

        <Text style={styles.notice}>
          {canPayPerBoost
            ? 'Pay-per-boost: 1 active boost at a time. Upgrade your plan for more simultaneous boosts. Boosts cannot be cancelled once applied.'
            : maxSimultaneous === 0
            ? 'Unlimited simultaneous boosts on your plan. Boosts cannot be cancelled once applied.'
            : `Your plan allows up to ${maxSimultaneous} simultaneous boost${maxSimultaneous !== 1 ? 's' : ''}. Boosts cannot be cancelled once applied.`}
        </Text>

        <Pressable
          style={styles.manageAllBtn}
          onPress={() => navigation.navigate('BoostManagement')}
        >
          <Feather name="bar-chart-2" size={14} color={BLUE} />
          <Text style={styles.manageAllText}>Manage All Boosts</Text>
          <Feather name="chevron-right" size={14} color={BLUE} />
        </Pressable>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
};

function BoostAnalyticsCard({ listing, isBoosted }: { listing: Property; isBoosted: boolean }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const [stats, setStats] = useState({
    totalImpressions: 0, cardViews: 0, detailViews: 0,
    searchResults: 0, carouselViews: 0, uniqueViewers: 0,
    bySection: {} as Record<string, number>,
  });
  const [comparison, setComparison] = useState<{
    duringBoost: { impressions: number; uniqueViewers: number };
    beforeBoost: { impressions: number; uniqueViewers: number };
    multiplier: number;
  } | null>(null);

  useEffect(() => {
    const boost = listing.listingBoost;
    if (!boost?.startedAt) return;
    getImpressionStats(listing.id, boost.startedAt).then(setStats);
    const hours = boost.boostType ? BOOST_TIERS[boost.boostType].hours
      : Math.max(1, Math.round((new Date(boost.expiresAt).getTime() - new Date(boost.startedAt).getTime()) / 3600000));
    getBoostComparison(listing.id, boost.startedAt, hours).then(setComparison);
  }, [listing.id]);

  const boost = listing.listingBoost;
  if (!boost?.startedAt) return null;

  const isExtended = boost.includesTopPicks;
  const dateRange = `${new Date(boost.startedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} — ${new Date(boost.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const multiplier = comparison?.multiplier || 1;

  return (
    <View style={styles.analyticsCard}>
      <View style={styles.analyticsHeader}>
        <Feather name="bar-chart-2" size={16} color="#3b82f6" />
        <Text style={styles.analyticsTitle}>
          {isExtended ? 'Boost Analytics' : 'Impressions'}
        </Text>
        {isBoosted ? (
          <View style={{ backgroundColor: 'rgba(34,197,94,0.15)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, marginLeft: 'auto' }}>
            <Text style={{ color: '#22c55e', fontSize: 10, fontWeight: '700' }}>LIVE</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.multiplierHero}>
        <Text style={styles.multiplierValue}>{multiplier}x</Text>
        <Text style={styles.multiplierLabel}>visibility increase</Text>
      </View>

      <Text style={styles.analyticsSubtitle}>{dateRange}</Text>

      <View style={styles.statsGrid}>
        <View style={styles.statsGridItem}>
          <Text style={styles.statsGridValue}>{stats.totalImpressions}</Text>
          <Text style={styles.statsGridLabel}>Impressions</Text>
        </View>
        <View style={styles.statsGridItem}>
          <Text style={styles.statsGridValue}>{stats.uniqueViewers}</Text>
          <Text style={styles.statsGridLabel}>Unique Viewers</Text>
        </View>
        <View style={styles.statsGridItem}>
          <Text style={styles.statsGridValue}>{stats.cardViews}</Text>
          <Text style={styles.statsGridLabel}>Card Views</Text>
        </View>
        <View style={styles.statsGridItem}>
          <Text style={styles.statsGridValue}>{stats.detailViews}</Text>
          <Text style={styles.statsGridLabel}>Detail Views</Text>
        </View>
      </View>

      {isExtended && Object.keys(stats.bySection).length > 0 ? (
        <View style={styles.sectionBreakdown}>
          <Text style={styles.sectionBreakdownTitle}>By Section</Text>
          {Object.entries(stats.bySection).map(([section, count]) => {
            const sectionLabels: Record<string, string> = {
              main_feed: 'Main Feed',
              top_picks: 'Top Picks',
              boosted_carousel: 'Boosted Carousel',
              search: 'Search Results',
            };
            const sectionColors: Record<string, string> = {
              main_feed: ACCENT,
              top_picks: AMBER_PI,
              boosted_carousel: BLUE,
              search: GREEN,
            };
            return (
              <View key={section} style={styles.sectionRow}>
                <View style={[styles.sectionDot, { backgroundColor: sectionColors[section] || '#fff' }]} />
                <Text style={styles.sectionName}>{sectionLabels[section] || section}</Text>
                <Text style={styles.sectionCount}>{count}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {comparison && comparison.beforeBoost.impressions > 0 ? (
        <View style={styles.comparisonRow}>
          <View style={styles.comparisonCol}>
            <Text style={styles.comparisonLabel}>Before Boost</Text>
            <Text style={styles.comparisonValue}>{comparison.beforeBoost.impressions}</Text>
            <Text style={styles.comparisonSub}>{comparison.beforeBoost.uniqueViewers} viewers</Text>
          </View>
          <View style={styles.comparisonArrow}>
            <Feather name="arrow-right" size={16} color={GREEN} />
          </View>
          <View style={styles.comparisonCol}>
            <Text style={[styles.comparisonLabel, { color: GREEN }]}>During Boost</Text>
            <Text style={[styles.comparisonValue, { color: GREEN }]}>{comparison.duringBoost.impressions}</Text>
            <Text style={styles.comparisonSub}>{comparison.duringBoost.uniqueViewers} viewers</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: theme.borderSubtle,
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
  scroll: { paddingHorizontal: 16, paddingBottom: 40 },
  listingInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  listingIcon: {
    width: 44, height: 44, borderRadius: 12,
    backgroundColor: 'rgba(255,107,91,0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  listingTitle: { fontSize: 15, fontWeight: '700', color: theme.text },
  listingAddress: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  activeBoostCard: { marginBottom: 16 },
  activeBoostGradient: {
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  activeBoostTitle: { fontSize: 18, fontWeight: '800', color: theme.text },
  activeBoostExpiry: { fontSize: 14, color: theme.text },
  activeBoostBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    backgroundColor: 'rgba(255,215,0,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  activeBoostBadgeText: { fontSize: 12, fontWeight: '600', color: GOLD },
  analyticsCard: {
    backgroundColor: 'rgba(59,130,246,0.08)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.15)',
  },
  analyticsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  analyticsTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  analyticsSubtitle: {
    fontSize: 12,
    color: theme.textFaint,
    marginTop: 4,
    marginBottom: 14,
  },
  multiplierHero: {
    alignItems: 'center',
    paddingVertical: 12,
    marginBottom: 4,
  },
  multiplierValue: {
    fontSize: 36,
    fontWeight: '900',
    color: '#3b82f6',
  },
  multiplierLabel: {
    fontSize: 12,
    color: theme.textFaint,
    fontWeight: '600',
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: theme.surface1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  statsGridItem: {
    width: '50%',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderRightWidth: 1,
    borderColor: theme.borderSubtle,
  },
  statsGridValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#3b82f6',
  },
  statsGridLabel: {
    fontSize: 10,
    color: theme.textFaint,
    marginTop: 2,
    fontWeight: '600',
  },
  sectionBreakdown: {
    marginTop: 14,
    backgroundColor: theme.surface1,
    borderRadius: 12,
    padding: 12,
  },
  sectionBreakdownTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.textMuted,
    marginBottom: 8,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  sectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sectionName: {
    flex: 1,
    fontSize: 13,
    color: theme.textMuted,
  },
  sectionCount: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  comparisonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    backgroundColor: theme.surface1,
    borderRadius: 12,
    padding: 14,
  },
  comparisonCol: {
    flex: 1,
    alignItems: 'center',
  },
  comparisonArrow: {
    paddingHorizontal: 12,
  },
  comparisonLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.textFaint,
    marginBottom: 4,
  },
  comparisonValue: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
  },
  comparisonSub: {
    fontSize: 10,
    color: theme.textFaint,
    marginTop: 2,
  },
  previewSection: {
    marginTop: 12,
    backgroundColor: theme.surface1,
    borderRadius: 10,
    padding: 10,
  },
  previewTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.textFaint,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  previewContent: {},
  previewItems: {
    gap: 8,
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  previewBadgeText: {
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  previewItemLabel: {
    fontSize: 12,
    color: theme.textMuted,
  },
  warningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,215,0,0.08)',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.15)',
  },
  warningText: { fontSize: 13, color: GOLD, flex: 1, lineHeight: 18 },
  freeBoostBanner: { marginBottom: 16 },
  freeBoostGradient: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.2)',
  },
  freeBoostContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  freeBoostIcon: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(255,176,0,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  freeBoostTitle: { fontSize: 15, fontWeight: '700', color: AMBER_PI },
  freeBoostSub: { fontSize: 12, color: theme.textFaint, marginTop: 1 },
  creditsSection: { marginBottom: 16 },
  creditsSectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 8,
  },
  creditsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  creditCard: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderTopWidth: 3,
  },
  creditCount: {
    fontSize: 22,
    fontWeight: '800',
  },
  creditLabel: {
    fontSize: 11,
    color: theme.textFaint,
    marginTop: 2,
    fontWeight: '600',
  },
  optionsSection: { marginBottom: 16 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: theme.text, marginBottom: 12 },
  optionCard: {
    backgroundColor: theme.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  bestValueBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,176,0,0.15)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 10,
  },
  bestValueText: { fontSize: 10, fontWeight: '700', color: AMBER_PI },
  optionTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  optionLabel: { fontSize: 15, fontWeight: '700', color: theme.text },
  durationChip: {
    alignSelf: 'flex-start',
    backgroundColor: theme.borderSubtle,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },
  durationChipText: { fontSize: 10, fontWeight: '700', color: theme.textFaint, letterSpacing: 0.5 },
  popularBadge: {
    alignSelf: 'flex-start',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },
  popularBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: 0.5,
  },
  optionDesc: { fontSize: 13, color: theme.textFaint, lineHeight: 18, marginBottom: 10 },
  optionPrice: { fontSize: 20, fontWeight: '800', color: theme.textMuted },
  optionPerks: { gap: 6 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  perkText: { fontSize: 12, color: theme.textMuted, fontWeight: '500' },
  useCreditBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  useCreditText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textMuted,
  },
  purchaseBtn: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  purchaseBtnText: { fontSize: 15, fontWeight: '700', color: theme.text },
  explainerBox: {
    backgroundColor: theme.surface1,
    borderRadius: 12,
    padding: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  explainerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  explainerTitle: { fontSize: 13, fontWeight: '700', color: theme.textMuted },
  explainerText: { fontSize: 12, color: theme.textFaint, lineHeight: 17 },
  notice: {
    fontSize: 12,
    color: theme.textSecondary,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 16,
  },
  payPerBoostBanner: { marginBottom: 16 },
  payPerBoostGradient: {
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.15)',
  },
  payPerBoostContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  payPerBoostIcon: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(255,176,0,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  payPerBoostTitle: { fontSize: 14, fontWeight: '700', color: AMBER_PI },
  payPerBoostSub: { fontSize: 12, color: theme.textFaint, marginTop: 2, lineHeight: 16 },
  payPerBoostUpgrade: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.borderSubtle,
  },
  payPerBoostUpgradeText: {
    fontSize: 11,
    color: theme.textFaint,
    flex: 1,
  },
  bulkSection: {
    marginTop: 24,
  },
  bulkDivider: {
    borderTopWidth: 1,
    borderColor: theme.borderSubtle,
    marginBottom: 16,
  },
  bulkTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  bulkSubtitle: {
    fontSize: 13,
    color: theme.textFaint,
    marginBottom: 16,
  },
  bulkTierSection: {
    marginBottom: 16,
  },
  bulkTierLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 8,
  },
  bulkPacksRow: {
    gap: 10,
    paddingRight: 4,
  },
  bulkPackCard: {
    width: 100,
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  packBadge: {
    position: 'absolute',
    top: -6,
    right: -4,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  packBadgeText: {
    fontSize: 8,
    fontWeight: '700',
    color: theme.text,
  },
  packSize: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  packPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.text,
  },
  packPerUnit: {
    fontSize: 11,
    color: theme.textFaint,
    marginTop: 2,
  },
  packDiscount: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
    marginTop: 4,
  },
  manageAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.2)',
    backgroundColor: 'rgba(96,165,250,0.06)',
  },
  manageAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: BLUE,
  },
});
