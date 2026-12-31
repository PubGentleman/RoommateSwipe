import React from 'react';
import { HostShell } from './_shell';
import { HostGroupsDeckD3 } from '../../../components/host/HostGroupsDeckD3';

/**
 * Web Host Groups swipe deck (D3 spec, Dec 29 2026).
 * Renders inside HostShell with room-fit filter and multi-listing Like chooser.
 */
export default function WebHostInviteGroupsScreen() {
  return (
    <HostShell activeKey="WebHostInviteGroups" scroll={false} deckHeader>
      <HostGroupsDeckD3 useWebRoutes={true} />
    </HostShell>
  );
}
