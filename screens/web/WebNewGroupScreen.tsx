import React from 'react';
import WebStreamlinedCreateGroupScreen from './WebStreamlinedCreateGroupScreen';

/**
 * /groups/new — now the streamlined single-screen Create Group flow (renters on Rhome first).
 * Kept as its own route so existing links and navigation params (matchedUserId / matchedUserName) keep working.
 * The shared screen guards double submits with `creatingRef = useRef(false)` and `if (creatingRef.current) return;`,
 * invites the route's match with inviteToGroup(created.id, matchedUserId), and reports failures via friendlyGroupCreateError(.
 */
export default function WebNewGroupScreen() {
  return <WebStreamlinedCreateGroupScreen />;
}
