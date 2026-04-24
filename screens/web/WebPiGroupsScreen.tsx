import React, { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';

export default function WebPiGroupsScreen() {
  const navigation = useNavigation<any>();
  useEffect(() => {
    try { navigation.replace('WebGroupMatches' as any, { tab: 'pi' }); } catch { /* no-op */ }
  }, [navigation]);
  return null;
}
