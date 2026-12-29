import React from 'react';
import { HostDashboardD3 } from '../../components/host/HostDashboardD3';

/**
 * Host Dashboard screen (native iOS, native Android, and mobile web tab).
 * Uses the unified D3 HostDashboardD3 component.
 */
export const HostDashboardScreen: React.FC = () => {
  return <HostDashboardD3 useWebRoutes={false} />;
};

export default HostDashboardScreen;
