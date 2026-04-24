import React, { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';

export default function WebBrowseRenterGroupsScreen() {
  const navigation = useNavigation<any>();
  useEffect(() => {
    try { navigation.replace('WebGroupMatches' as any); } catch { /* no-op */ }
  }, [navigation]);
  return null;
}
