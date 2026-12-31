/**
 * CTO-245: placeholder for /offer/:code. Unstyled on purpose: Designer owns the landing page.
 * Logic only: preview the offer, keep the code for a signed-out visitor, and redeem automatically
 * once the visitor is signed in (including right after sign-up or login).
 */
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getOfferLinkPreview, redeemOfferLink, trackOfferLinkEvent, OfferLinkPreview, OfferRedeemResult } from '../../services/offerLinkService';
import { normalizeOfferCode, savePendingOfferCode, clearPendingOfferCode } from '../../utils/offerLink';

export default function WebOfferLinkScreen() {
  const route = useRoute<any>();
  const { user } = useAuth() as any;
  const code = normalizeOfferCode(route?.params?.code);
  const [preview, setPreview] = useState<OfferLinkPreview | null>(null);
  const [result, setResult] = useState<OfferRedeemResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!code) { setPreview({ state: 'not_found' }); return; }
    getOfferLinkPreview(code).then((p) => { if (!cancelled) setPreview(p); }).catch(() => { if (!cancelled) setPreview({ state: 'not_found' }); });
    trackOfferLinkEvent(code, 'click');
    if (!user?.id) savePendingOfferCode(code);
    return () => { cancelled = true; };
  }, [code, user?.id]);

  useEffect(() => {
    let cancelled = false;
    if (!code || !user?.id || !preview || preview.state !== 'valid') return;
    redeemOfferLink(code).then((r) => {
      if (cancelled) return;
      setResult(r);
      if (r.status !== 'error' && r.status !== 'unauthenticated') clearPendingOfferCode();
    });
    return () => { cancelled = true; };
  }, [code, user?.id, preview?.state]);

  return (
    <View testID="offer-link">
      <Text testID="offer-link-state">{result ? result.status : preview ? preview.state : 'loading'}</Text>
    </View>
  );
}
