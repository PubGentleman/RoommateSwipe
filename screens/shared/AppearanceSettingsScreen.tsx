import { WAVE2_D3 } from '../../theme/wave2D3';
import React from 'react';
import { ScrollView } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { AppearancePicker } from '../../components/AppearancePicker';

/**
 * Settings → Appearance. TODO(ship): register as a route and add a "Appearance" row to the
 * settings list in screens/shared/ProfileScreen.tsx — that file is >100 KB and couldn't be read
 * from Replit, so the row isn't wired here (no invented code).
 */
export default function AppearanceSettingsScreen() {
  const { theme } = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 16 }} testID="appearance-settings">
      <AppearancePicker />
    </ScrollView>
  );
}
