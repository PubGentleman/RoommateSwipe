import React from 'react';
import { Pressable, Text } from 'react-native';
import type { Property } from '../types/models';
import { listingEligibleForGroup } from '../utils/wholeApartment';
import { A1ApartmentCard, a1FromProperty } from './listingDetail/A1ApartmentCard';
import { apartmentDetailD3 } from './listingDetail/apartmentDetailD3';
import { ROOMS_FOR_RENT_ENABLED } from '../constants/roomsForRentFlag';
import { roomsCardPrice } from '../utils/roomsForRent';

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
  onTourPress?: () => void;
  isInterested?: boolean;
  interestCount?: number | null;
  onPiPress?: () => void;
  onShortlistPress?: () => void;
  isDark?: boolean;
  onCopyLink?: (listing: any) => void;
  /** When set, overrides the card's own check of whether this listing can be shared with a group. */
  groupEligible?: boolean;
}

/** Native grid card: the shared A1 apartment card (Design Batch 1). */
export const MarketplaceGridCard: React.FC<MarketplaceGridCardProps> = ({
  item, cardWidth, photoHeight, isSaved, isShortlisted = false, canShortlist = false, shortlistBusy = false,
  onPress, onSavePress, onInterestedPress, onTourPress, isInterested = false, onShortlistPress, isDark = false, groupEligible, onCopyLink,
}) => {
  const P = apartmentDetailD3(isDark);
  const data = a1FromProperty(item, ROOMS_FOR_RENT_ENABLED ? roomsCardPrice(item) : null);
  const tour = data.whole && !!onTourPress;
  const showShortlist = !!canShortlist && !!onShortlistPress && (groupEligible ?? listingEligibleForGroup(item as any));
  return (
    <A1ApartmentCard
      onCopyLink={onCopyLink}
      data={data}
      isDark={isDark}
      saved={isSaved}
      onOpen={onPress}
      onSave={onSavePress}
      onPrimary={tour ? onTourPress! : (onInterestedPress ?? onPress)}
      primaryLabel={tour ? 'Request a tour' : isInterested ? 'Interested' : "I'm interested"}
      primaryDone={!tour && isInterested}
      style={{ width: cardWidth }}
      photoHeight={Math.min(photoHeight, 250)}
      testID={`marketplace-grid-card-${item.id}`}
      saveTestID={`marketplace-save-btn-${item.id}`}
      primaryTestID={tour ? `marketplace-tour-btn-${item.id}` : `marketplace-interested-btn-${item.id}`}
      extra={showShortlist ? (
        <Pressable onPress={onShortlistPress} disabled={shortlistBusy} accessibilityRole="button" accessibilityState={{ selected: isShortlisted, disabled: shortlistBusy }}
          style={{ minHeight: 44, justifyContent: 'center' }} testID={`marketplace-shortlist-btn-${item.id}`}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: P.link }}>{isShortlisted ? 'On group shortlist' : 'Add to group shortlist'}</Text>
        </Pressable>
      ) : null}
    />
  );
};

export default MarketplaceGridCard;
