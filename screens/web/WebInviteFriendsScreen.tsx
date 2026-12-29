import React from 'react';
import { InviteFriendsBody } from '../../components/boost/InviteFriendsBody';
import { BoostWebFrame } from './BoostWebFrame';
import { INVITE_COPY } from '../../constants/boostDraftStrings';

/** CTO-66: web Invite friends, redesigned to the 10-boost spec (boosts, not credits). */
export default function WebInviteFriendsScreen() {
  return (
    <BoostWebFrame title={INVITE_COPY.screenTitle} testID="invite-friends-screen">
      <InviteFriendsBody />
    </BoostWebFrame>
  );
}
