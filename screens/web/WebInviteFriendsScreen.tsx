import React from 'react';
import { InviteFriendsBody } from '../../components/boost/InviteFriendsBody';
import { InviteFriendsFrame } from './BoostWebFrame';
import { INVITE_COPY } from '../../constants/boostDraftStrings';

/** CTO-66 / CTO-247: web Invite friends. User-initiated SMS, email, sharing and copying; no automatic sending or contact access. */
export default function WebInviteFriendsScreen() {
  return (
    <InviteFriendsFrame title={INVITE_COPY.screenTitle} testID="invite-friends-screen">
      <InviteFriendsBody />
    </InviteFriendsFrame>
  );
}
