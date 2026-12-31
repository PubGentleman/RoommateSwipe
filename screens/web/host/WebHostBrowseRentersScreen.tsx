import React from 'react';
import { HostShell } from './_shell';
import { HostRoommatesDeckD3 } from '../../../components/host/HostRoommatesDeckD3';

/**
 * Web Host Roommates swipe deck (D3 spec).
 * Uses the unified host-safe HostRoommatesDeckD3 inside HostShell.
 */
export default function WebHostBrowseRentersScreen() {
  return (
    <HostShell activeKey="WebHostBrowseRenters" scroll={false} deckHeader>
      <HostRoommatesDeckD3 useWebRoutes={true} />
    </HostShell>
  );
}
