import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getProfileViews } from '../../services/profileService';
import { getSubscription } from '../../services/subscriptionService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { BETA_MODE } from '../../constants/betaConfig';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';

/**
 * Pass 21 (P2-5): paid renter upsells only exist when beta is over AND the renter paywall switch is on.
 * In beta every renter keeps all renter features, so profile views are never blurred behind "Upgrade".
 */
export const PROFILE_VIEWS_UPSELL_ENABLED = !BETA_MODE && RENTER_PAYWALL_ENABLED;

/** Pass 21 (P3-6): renters open the roommate profile; hosts / agents / companies open the host-facing renter detail. */
export function profileViewTarget(viewerRole: string | null | undefined): 'WebRenterProfileDetail' | 'WebRoommateDetail' {
  return viewerRole === 'host' ? 'WebRenterProfileDetail' : 'WebRoommateDetail';
}

import { palette } from '../../constants/tokens';
const AV_GRADIENTS: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];

function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms)) return '';
  const s = Math.floor(ms / 1000);
  if (s < 60) return 'Just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function initialsOf(name?: string | null): string {
  return safeInitials(name);
}

export default function WebProfileViewsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [views, setViews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [premium, setPremium] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [rows, sub] = await Promise.all([
        getProfileViews(user.id),
        getSubscription(user.id).catch(() => null),
      ]);
      setViews(rows || []);
      const plan = String((sub as any)?.plan || (sub as any)?.plan_id || '').toLowerCase();
      setPremium(plan === 'plus' || plan === 'elite' || plan === 'pro' || plan === 'business' || plan === 'premium');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    if (premium || !PROFILE_VIEWS_UPSELL_ENABLED) return views.map((v) => ({ ...v, blurred: false }));
    return views.map((v, i) => ({ ...v, blurred: i >= 2 }));
  }, [views, premium]);
  const viewTarget = profileViewTarget((user as any)?.role);

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <H2>Profile views</H2>
        <Sub>People who checked out your profile recently</Sub>

        {!premium && PROFILE_VIEWS_UPSELL_ENABLED ? (
          <Card style={{ marginTop: 16, backgroundColor: '#FFFFFF', borderColor: 'rgba(17,17,17,0.08)' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Feather name="eye" size={16} color={C.ink} />
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Unlock who's viewing you</Text>
            </View>
            <Text style={{ fontSize: 14, color: C.ink2, marginTop: 4 }}>Upgrade to Premium to see all profile views and like-backs.</Text>
            <Button label="Upgrade" onPress={() => navigation.navigate('WebPlans' as any)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : visible.length === 0 ? (
          <Card style={{ marginTop: 16, padding: 32, alignItems: 'center' }}>
            <Feather name="eye-off" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>No views yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Complete your profile and start matching to attract views.</Sub>
          </Card>
        ) : (
          <View style={{ marginTop: 16, gap: 10 }}>
            {visible.map((v, i) => {
              const viewer = v.viewer || {};
              const name = v.blurred ? '???' : (displayNameOf(viewer, 'Someone'));
              const initials = v.blurred ? '??' : initialsOf(displayNameOf(viewer, ''));
              return (
                <Card key={v.id || i}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={v.blurred ? ({ filter: 'blur(8px)' } as any) : null}>
                      <Avatar initials={initials} size={48} gradient={AV_GRADIENTS[i % AV_GRADIENTS.length]} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{name}</Text>
                      <Text style={{ fontSize: 14, color: C.ink3 }}>{v.blurred ? 'Hidden · Upgrade to see' : 'Viewed your profile'}</Text>
                      <Text style={{ fontSize: 14, color: C.ink4, marginTop: 2 }}>{timeAgo(v.created_at)}</Text>
                    </View>
                    {!v.blurred && viewer.id ? (
                      <Button label="View" variant="outline" size="sm" onPress={() => navigation.navigate(viewTarget as any, { userId: viewer.id })} />
                    ) : (
                      <Badge variant="neutral">Locked</Badge>
                    )}
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}
