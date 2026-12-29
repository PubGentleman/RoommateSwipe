import React from 'react';
import { HostShell } from './host/_shell';
import { HostDashboardD3 } from '../../components/host/HostDashboardD3';

/**
 * Web Host Dashboard screen (desktop web 1440 & narrow web route).
 * Renders inside HostShell with the unified D3 HostDashboardD3 component.
 */
export default function WebHostDashboardScreen() {
  return (
    <HostShell activeKey="WebHostDashboard" scroll={false}>
      <HostDashboardD3 useWebRoutes={true} />
    </HostShell>
  );
}
