import React from 'react';
import { InviteFriendsBody } from '../../components/boost/InviteFriendsBody';
import { BoostWebFrame } from '../web/BoostWebFrame';
import { INVITE_COPY } from '../../constants/boostDraftStrings';

/**
 * CTO-66: Invite friends, redesigned to Designer's 10-boost spec (boosts, not credits).
 * Removed: "Give $5, Get $5", credits copy, "$ credits" badge, "$ earned", "+$N", the rewards ladder,
 * the old status colors, and the Contacts / SMS shortcuts. Sharing is user-initiated through the share sheet or copy only.
 */
export default function InviteFriendsScreen() {
  return (
    <BoostWebFrame title={INVITE_COPY.screenTitle} testID="invite-friends-screen">
      <InviteFriendsBody />
    </BoostWebFrame>
  );
}
