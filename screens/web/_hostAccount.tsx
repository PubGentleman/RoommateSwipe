import React, { useCallback } from 'react';
import { Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HostShell } from './host/_shell';
import { B1 } from '../../components/d3/batch1Tokens';
import { D3ProfileAndSettingsView } from '../../components/profile/D3ProfileAndSettingsView';

/** Host Profile & settings — shares the exact same D3 architecture as Renter Profile & settings. */
export function WebHostAccountPage() {
  const navigation = useNavigation<any>();
  const onNavigate = useCallback((webKey: string, nativeKey?: string, params?: any) => {
    const target = Platform.OS === 'web' ? webKey : (nativeKey || webKey);
    try { navigation.navigate(target as any, params); } catch { /* no-op */ }
  }, [navigation]);

  return (
    <HostShell activeKey="WebProfile" noPadding bg={B1.canvas}>
      <D3ProfileAndSettingsView isHost onNavigate={onNavigate} />
    </HostShell>
  );
}
