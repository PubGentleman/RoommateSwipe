import React from 'react';
import { InviteFriendsBody } from '../../components/boost/InviteFriendsBody';
import { InviteFriendsFrame } from '../web/BoostWebFrame';
import { INVITE_COPY } from '../../constants/boostDraftStrings';

/**
 * CTO-66 / CTO-247: Invite friends, redesigned to Designer's invite text/email spec (boosts, not credits).
 * Removed: "Give $5, Get $5", credits copy, "$ credits" badge, "$ earned", "+$N", the rewards ladder and the old status colors.
 * User-initiated SMS, email composers, the share sheet and copying are allowed.
 * Automatic sending and access to contacts remain excluded.
 */
export default function InviteFriendsScreen() {
  return (
    <InviteFriendsFrame title={INVITE_COPY.screenTitle} testID="invite-friends-screen">
      <InviteFriendsBody />
    </InviteFriendsFrame>
  );
}
