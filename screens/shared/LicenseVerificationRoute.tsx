// CTO-69: route wrapper so hosts (agents / companies) can check or retry license verification from Profile.
// Uses the existing LicenseVerificationScreen UI and the existing verify-license service; no new visuals.
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { B8Page, B8Card } from '../../components/batch8/b8ui';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import LicenseVerificationScreen from './LicenseVerificationScreen';
import { getMyLicense, submitLicense, type MyLicense } from '../../services/licenseService';
import type { LicenseClaim, StoredLicense } from '../../supabase/functions/_shared/license/index.ts';

export default function LicenseVerificationRoute() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const [current, setCurrent] = useState<MyLicense | null>(null);
  useEffect(() => {
    let alive = true;
    if (user?.id) getMyLicense(user.id).then((r) => { if (alive) setCurrent(r); }).catch(() => {});
    return () => { alive = false; };
  }, [user?.id]);
  const ht = String((user as any)?.hostType || '').toLowerCase();
  useEffect(() => {
    // License checks are only for agents and companies.
    if (user && ht !== 'agent' && ht !== 'company') {
      if (navigation.canGoBack?.()) navigation.goBack();
    }
  }, [user, ht, navigation]);
  return (
    <B8Page title="NY real estate license" testID="license-verification-route">
      <View style={{ maxWidth: 640, width: '100%' }}>
      <B8Card style={{ padding: 18 }}>
      <LicenseVerificationScreen
        embedded
        current={current ? { status: current.status as StoredLicense['status'], expiresOn: current.expiresOn, licenseNumber: current.licenseNumber, state: current.state } : null}
        onSubmit={async (claim: LicenseClaim) => {
          const r = await submitLicense(claim);
          return { status: r.status, failedChecks: r.failedChecks, expiresOn: r.expiresOn };
        }}
      />
      </B8Card>
      </View>
    </B8Page>
  );
}
