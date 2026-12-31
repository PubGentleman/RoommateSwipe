import { ThreadListingPreviewCard } from '../messages/ThreadListingPreview';
/**
 * Renders the listing part of a group chat message: a listing card for shared listings and for pasted
 * rhomeapp.io listing links, plus the message text with any listing links made tappable.
 * Returns null when the message has nothing to do with a listing, so callers render their normal bubble.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { GroupListingMessageCard, openListing } from './GroupListingMessageCard';
import { isListingShareText, listingIdsInText, sharedListingIdOf, splitListingLinks, LISTING_SHARE_KIND } from '../../utils/groupListingShare';

export function useListingMessageParts(message: { content?: string | null; metadata?: any } | null | undefined) {
  const listingId = sharedListingIdOf(message);
  const linked = listingIdsInText(message?.content);
  const isShare = message?.metadata?.kind === LISTING_SHARE_KIND;
  return { listingId, linked, isShare };
}

export function GroupListingMessageBlock({
  message, groupId, viewerId, isMe, textColor, canShortlist = true, fill = false,
}: {
  /** The parent message row already sets the 85% width and alignment. */
  fill?: boolean;
  message: { content?: string | null; metadata?: any };
  groupId: string | null;
  viewerId: string | null | undefined;
  isMe: boolean;
  textColor: string;
  canShortlist?: boolean;
}) {
  const navigation = useNavigation<any>();
  const { listingId, linked, isShare } = useListingMessageParts(message);
  if (!listingId) return null;
  const content = String(message.content ?? '');
  const onlyLink = linked.length === 1 && content.trim().replace(/[.,!]$/, '') === splitListingLinks(content).find((x) => x.type === 'link')?.text;
  const hideText = isShare ? isListingShareText(content) || !content.trim() : onlyLink;
  const extraIds = linked.filter((id) => id !== listingId).slice(0, 2);
  const remainingText = splitListingLinks(content).filter((seg) => seg.type === 'text').map((seg) => seg.text).join('').trim();
  const overflowIds = linked.filter((id) => id !== listingId).slice(2);
  return (
    <View
      style={{ gap: 6, alignItems: 'stretch', width: fill ? '100%' : '85%', maxWidth: fill ? '100%' : 420, minWidth: 0, flexShrink: 1, alignSelf: isMe ? 'flex-end' : 'flex-start' }}
      testID="group-listing-message"
    >
      {!hideText && !!remainingText ? (
        <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: isMe ? '#FFF1EF' : '#FFFFFF', borderWidth: 1, borderColor: isMe ? 'rgba(255,90,74,0.22)' : 'rgba(17,17,17,0.08)', maxWidth: '100%', alignSelf: isMe ? 'flex-end' : 'flex-start' }}>
          <Text style={{ fontSize: 14, color: textColor, lineHeight: 20 }}>{remainingText}</Text>
        </View>
      ) : null}
      <GroupListingMessageCard listingId={listingId} groupId={groupId} viewerId={viewerId} canShortlist={canShortlist} />
      {overflowIds.map((id) => <ThreadListingPreviewCard key={id} listingId={id} onOpen={(lid) => openListing(navigation, lid)} />)}
      {extraIds.map((id) => (
        <GroupListingMessageCard key={id} listingId={id} groupId={groupId} viewerId={viewerId} canShortlist={canShortlist} />
      ))}
    </View>
  );
}

export default GroupListingMessageBlock;
