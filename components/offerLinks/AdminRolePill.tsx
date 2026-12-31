import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { normalizeAdminRole, ROLE_LABELS } from '../../utils/adminPermissions';
import { getAdminWhoami } from '../../services/adminConsoleService';

export function AdminRolePill({ role }: { role: unknown }) {
  const normalized = normalizeAdminRole(role);
  const label = normalized ? ROLE_LABELS[normalized]?.trim() : '';
  if (!label) return null;
  return (
    <View testID="admin-role-pill" style={{ height: 28, borderRadius: 999, paddingHorizontal: 12, backgroundColor: '#111111', alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' }}>
      <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: '600', fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter-SemiBold', includeFontPadding: false }}>{label}</Text>
    </View>
  );
}

/** Native admin dashboard header; the shared web role hook is web-only. */
export function NativeAdminRolePill() {
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getAdminWhoami().then((w) => { if (alive) setRole(w?.role ?? null); }).catch(() => { if (alive) setRole(null); });
    return () => { alive = false; };
  }, []);
  return role ? <View style={{ marginTop: 8 }}><AdminRolePill role={role} /></View> : null;
}
