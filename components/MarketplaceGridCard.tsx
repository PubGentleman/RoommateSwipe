import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from './VectorIcons';
import { ListingPhoto } from './ListingPhoto';
import {
  NATIVE_D3_TOKENS,
  formatMarketplacePrice,
  formatMarketplaceCardSubtitle,
} from '../utils/nativeMarketplaceLayout';
import type { Property } from '../types/models';
import SubwayLineBadge from './SubwayLineBadge';
import { transitForCard } from '../utils/transitFit';
import { useMyTransit } from '../hooks/useMyTransit';
import { listingEligibleForGroup } from '../utils/wholeApartment';
import { CardPhotoCarousel } from './CardPhotoCarousel';
import { CardHostRow } from './CardHostRow';
import { ApartmentCardPhotoActions } from './ApartmentCardPhotoActions';
import { ApartmentCardActionBar } from './ApartmentCardActionBar';
import { ApartmentCardMetaBadges } from './ApartmentCardMetaBadges';
import { formatAvailableMoveIn } from '../utils/formatMoveInDate';
import { listingCardFactChips } from '../utils/cardFacts';
import {
  formatUpfrontCostTag,
  formatFreshnessBadge,
  extractDealbreakers,
  dedupeFactChips,
  formatPerPersonSplit,
} from '../utils/apartmentCardMeta';
import type { CardHostIdentity } from '../utils/cardHostIdentity';
import { getListingTypeTagLabel } from '../theme/rhomeTokens';
import { factChipIcon } from '../theme/cardDesignA1R1';

export interface MarketplaceGridCardProps {
  item: Property;
  cardWidth: number;
  photoHeight: number;
  isSaved: boolean;
  isShortlisted?: boolean;
  canShortlist?: boolean;
  shortlistBusy?: boolean;
  fitScore?: number | null;
  onPress: () => void;
  onSavePress: () => void;
  onHidePress?: () => void;
  onSharePress?: () => void;
  onInterestedPress?: () => void;
  onSuperPress?: () => void;
  isInterested?: boolean;
  interestCount?: number | null;
  onPiPress?: () => void;
  onShortlistPress?: () => void;
  isDark?: boolean;
  /** When set, overrides the card's own check of whether this listing can be shared with a group. */
  groupEligible?: boolean;
}

/**
 * Native Direction 3 (Facebook Marketplace) 2-column photo-first listing card.
 * Max 3 clean scannable lines below the photo:
 *   1) Price ($1,450/mo)
 *   2) Neighborhood · Room / Whole Apt
 *   3) Compact amber Pi pill ([π] Ask Pi / [π] Fit %) + optional factual live-in host cue
 * Zero text clutter over the photo and zero Fair Housing leaks.
 */
export const MarketplaceGridCard: React.FC<MarketplaceGridCardProps> = ({
  item,
  cardWidth,
  photoHeight,
  isSaved,
  isShortlisted = false,
  canShortlist = false,
  shortlistBusy = false,
  fitScore = null,
  onPress,
  onSavePress,
  onHidePress,
  onSharePress,
  onInterestedPress,
  onSuperPress,
  isInterested = false,
  interestCount = null,
  onPiPress,
  onShortlistPress,
  isDark = false,
  groupEligible,
}) => {
  const myTransit = useMyTransit();
  const tc = (() => {
    try {
      return transitForCard({ coordinates: (item as any).coordinates, neighborhood: item.neighborhood, transitInfo: item.transitInfo }, myTransit);
    } catch {
      return null;
    }
  })();
  const transitLines = tc?.view?.lines || [];
  const closestStop = tc?.view?.stop;
  const isRoom = item.roomType === 'room' || item.roomType === 'shared_room';
  const detailBits: string[] = [];
  if (item.bedrooms != null) detailBits.push(item.bedrooms === 0 ? 'Studio' : `${item.bedrooms} bd${isRoom ? ' total' : ''}`);
  if (item.bathrooms != null) detailBits.push(`${item.bathrooms} ba${isRoom ? ' shared' : ''}`);
  if (item.rooms_available && item.bedrooms && item.rooms_available < item.bedrooms) detailBits.push(`${item.rooms_available} avail`);
  if (item.sqft) detailBits.push(`${item.sqft.toLocaleString()} sqft`);
  const availText = item.available
    ? 'Available now'
    : item.availableDate
      ? (formatAvailableMoveIn(item.availableDate as any) ?? '')
      : '';
  const metaInput = {
    monthlyRent: item.price,
    bedrooms: item.bedrooms,
    bedroomsNum: item.bedroomsNum,
    roomType: item.roomType,
    roomTypeRaw: item.roomTypeRaw,
    listingType: item.listing_type,
    depositMode: item.depositMode,
    securityDeposit: item.securityDeposit,
    noFee: (item as any).noFee ?? (item as any).no_fee,
    brokerFee: (item as any).brokerFee ?? (item as any).broker_fee,
    createdAt: item.createdAt,
    amenities: item.amenities,
    privateBath: (item as any).privateBath ?? (item as any).privateBathroom,
    petsAllowed: (item as any).petsAllowed,
    petPolicy: item.petPolicy,
    rooms: item.rooms,
  };
  const perPerson = formatPerPersonSplit(metaInput);
  const upfront = formatUpfrontCostTag(metaInput);
  const freshness = formatFreshnessBadge(item.createdAt);
  const dealbreakers = extractDealbreakers(metaInput, 3);
  const rawFacts: string[] = listingCardFactChips({
    hostLivesIn: item.hostLivesIn,
    leaseTerm: item.leaseTerm,
    leaseTermsOffered: item.leaseTermsOffered,
    propertyType: item.propertyType,
    amenities: item.amenities,
  }, 5);
  const facts = dedupeFactChips(rawFacts, dealbreakers, upfront);
  const showShortlist = !!canShortlist && !!onShortlistPress && (groupEligible ?? listingEligibleForGroup(item as any));
  const priceLabel = formatMarketplacePrice(item.price);
  const subtitle = formatMarketplaceCardSubtitle(item);
  const surfaceBg = isDark ? '#1A1A1A' : NATIVE_D3_TOKENS.surface;
  const borderCol = isDark ? '#2E2E2E' : NATIVE_D3_TOKENS.hairline;
  const inkCol = isDark ? '#F4F4F2' : NATIVE_D3_TOKENS.ink;
  const mutedCol = isDark ? '#B8B8B8' : NATIVE_D3_TOKENS.inkSecondary;

  const typeTag = getListingTypeTagLabel(item.roomType, item.roomType === 'entire');
  const boosted = !!((item as any).listingBoost?.isActive && new Date((item as any).listingBoost.expiresAt) > new Date());

  return (
    // A1 (Dec 27 2026): shadow/elevation lives on the outer wrapper; clipping lives on the inner card so Android shadows render.
    <View
      style={[
        styles.cardShadow,
        { width: cardWidth, backgroundColor: surfaceBg, borderRadius: 16 },
      ]}
    >
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: surfaceBg,
          borderColor: borderCol,
          opacity: pressed ? 0.96 : 1,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${item.title || subtitle}, ${priceLabel}, ${subtitle}`}
      testID={`marketplace-grid-card-${item.id}`}
    >
      <View style={[styles.photoWrap, { height: photoHeight }]}>
        <CardPhotoCarousel
          photos={item.photos}
          fallbackPhoto={(item as any).images?.[0]}
          style={styles.photo}
          compact
          placeholder={<ListingPhoto photos={item.photos} uri={(item as any).images?.[0]} style={styles.photo} accessibilityLabel={`Photo of ${item.title || subtitle}`} />}
          accessibilityLabel={`Photo of ${item.title || subtitle}`}
          testID={`marketplace-card-photos-${item.id}`}
        />
        <View style={styles.photoTagRow} pointerEvents="none" testID={`marketplace-card-tag-${item.id}`}>
          <View style={[styles.unitPill, isDark && { backgroundColor: 'rgba(26,26,26,0.92)', borderColor: '#2E2E2E' }]}>
            <Text style={[styles.unitPillText, { color: inkCol }]} numberOfLines={1}>{typeTag}</Text>
          </View>
          {boosted ? (
            <View style={styles.boostPill}>
              <Text style={styles.boostPillText}>BOOSTED</Text>
            </View>
          ) : null}
        </View>
        <ApartmentCardPhotoActions
          listingId={item.id}
          title={item.title}
          neighborhood={item.neighborhood}
          priceLabel={priceLabel}
          compact
          onHide={onHidePress}
          onShare={onSharePress}
          hideTestID={`marketplace-hide-btn-${item.id}`}
          shareTestID={`marketplace-share-btn-${item.id}`}
        />
      </View>

      <View style={styles.body}>
        <View style={styles.priceRow}>
          <Text
            style={[styles.price, { color: inkCol }]}
            numberOfLines={1}
          >
            {priceLabel}
          </Text>
          {perPerson ? (
            <View style={styles.perPersonPill} testID={`marketplace-card-per-person-${item.id}`}>
              <Text style={styles.perPersonText} numberOfLines={1}>{perPerson.label}</Text>
            </View>
          ) : null}
        </View>
        {item.title ? (
          <Text style={[styles.title, { color: inkCol }]} numberOfLines={2} testID={`marketplace-card-title-${item.id}`}>
            {item.title}
          </Text>
        ) : null}
        <Text
          style={[styles.subtitle, { color: mutedCol }]}
          numberOfLines={1}
        >
          {subtitle}{availText ? ` · ${availText}` : ''}
        </Text>
        {detailBits.length ? (
          <Text style={[styles.details, { color: inkCol }]} numberOfLines={1} testID={`marketplace-card-details-${item.id}`}>
            {detailBits.join(' · ')}
          </Text>
        ) : null}
        {transitLines.length ? (
          <View style={styles.transitRow} testID={`marketplace-card-transit-${item.id}`} accessibilityLabel="Transit">
            {transitLines.slice(0, 5).map((line) => (
              <SubwayLineBadge key={line.line} line={line.line} size="sm" />
            ))}
            {transitLines.length > 5 ? <Text style={[styles.transitText, { color: mutedCol }]}>+{transitLines.length - 5}</Text> : null}
          </View>
        ) : null}
        {transitLines.length && closestStop ? (
          <Text style={[styles.transitText, { color: mutedCol }]} numberOfLines={1}>
            {closestStop.name} · {closestStop.walkMin} min walk
          </Text>
        ) : null}
        <CardHostRow host={(item as any).hostCard as CardHostIdentity | undefined} hostLivesIn={item.hostLivesIn} compact ink={inkCol} muted={mutedCol} testID={`marketplace-card-host-${item.id}`} />
        <ApartmentCardMetaBadges
          upfrontCostTag={upfront}
          freshnessBadge={freshness}
          interestCount={interestCount}
          dealbreakers={dealbreakers}
          compact
          isDark={isDark}
          testIDPrefix={`marketplace-meta-${item.id}`}
        />
        {facts.length ? (
          <View style={styles.chips}>
            {facts.map((f) => (
              <View key={f} style={styles.chip}>
                <Feather name={factChipIcon(f) as any} size={14} color={mutedCol} />
                <Text style={[styles.chipText, { color: inkCol }]}>{f}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.footerRow}>
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              (onPiPress || onPress)();
            }}
            style={styles.piPill}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={typeof fitScore === 'number' ? `Pi fit ${Math.round(fitScore)} percent` : 'Ask Pi about this listing'}
            testID={`marketplace-pi-pill-${item.id}`}
          >
            <View style={styles.piBadge}>
              <Text style={styles.piSymbol}>π</Text>
            </View>
            <Text style={styles.piPillText} numberOfLines={1}>
              {typeof fitScore === 'number' ? `${Math.round(fitScore)}% Fit` : 'Ask Pi'}
            </Text>
          </Pressable>

          {showShortlist ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation?.();
                onShortlistPress();
              }}
              disabled={shortlistBusy}
              hitSlop={6}
              style={[
                styles.shortlistBtn,
                isShortlisted && styles.shortlistBtnActive,
              ]}
              accessibilityRole="button"
              accessibilityLabel={isShortlisted ? 'Shortlisted with group' : 'Shortlist with group'}
              accessibilityState={{ selected: isShortlisted, disabled: shortlistBusy }}
              testID={`marketplace-shortlist-btn-${item.id}`}
            >
              <Feather
                name={isShortlisted ? 'check' : 'users'}
                size={12}
                color={isShortlisted ? NATIVE_D3_TOKENS.coralText : mutedCol}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ApartmentCardActionBar
        saved={isSaved}
        interested={isInterested}
        compact
        isDark={isDark}
        onSave={onSavePress}
        onInterested={onInterestedPress ?? onPress}
        onSuper={onSuperPress ?? onInterestedPress ?? onPress}
        saveTestID={`marketplace-save-btn-${item.id}`}
        interestedTestID={`marketplace-interested-btn-${item.id}`}
        superTestID={`marketplace-super-btn-${item.id}`}
      />
    </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  cardShadow: {
    ...Platform.select({
      ios: {
        shadowColor: '#111111',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(17,17,17,0.06)',
      } as any,
      default: {},
    }),
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  photoTagRow: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingRight: 96,
    zIndex: 4,
  },
  unitPill: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.93)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    maxWidth: '100%',
  },
  unitPillText: {
    fontSize: 14,
    fontWeight: '700',
  },
  boostPill: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#FFB000',
  },
  boostPillText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
  },
  photoWrap: {
    width: '100%',
    backgroundColor: NATIVE_D3_TOKENS.surfaceMuted,
    position: 'relative',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  saveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 6,
  },
  priceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  price: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  perPersonPill: {
    backgroundColor: '#FFF0EE',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  perPersonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62F28',
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 18,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  details: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 17,
  },
  transitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 3,
    marginTop: 2,
  },
  transitText: {
    fontSize: 14,
    lineHeight: 16,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 6,
  },
  piPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    backgroundColor: '#FFB000',
    paddingVertical: 4,
    paddingLeft: 5,
    paddingRight: 9,
    borderRadius: NATIVE_D3_TOKENS.pillRadius,
    flexShrink: 1,
  },
  piBadge: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: NATIVE_D3_TOKENS.piAmber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  piSymbol: {
    fontSize: 14,
    fontWeight: '900',
    color: NATIVE_D3_TOKENS.onPiAmber,
    lineHeight: 14,
  },
  piPillText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
  },
  shortlistBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: NATIVE_D3_TOKENS.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortlistBtnActive: {
    backgroundColor: NATIVE_D3_TOKENS.coralTint,
  },
});

export default MarketplaceGridCard;
