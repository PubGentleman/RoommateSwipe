import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, BatchCard, DISPLAY, TAP, ripple } from './BatchPrimitives';
import { leaseDetailItems, money, netEffective, priceHistoryLines, type ListingFactsInput } from '../../utils/listingFacts';
import { fetchPriceHistory, type PriceHistoryRow } from '../../services/areaSpotlightService';
import { leaseTermLabel } from '../../utils/leaseTerm';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';

export function listingFactsFromProperty(p: any): ListingFactsInput {
  return {
    rent: p?.price, amenities: p?.amenities, description: p?.description, petPolicy: p?.petPolicy, petsAllowed: p?.petsAllowed,
    depositMode: p?.depositMode, securityDeposit: p?.securityDeposit, noFee: p?.noFee ?? p?.no_fee, brokerFee: p?.brokerFee ?? p?.broker_fee,
    leaseTerm: p?.leaseTerm, concessionMonths: p?.concessionMonths,
  };
}

const ICON = { pets: 'paw', utilities: 'zap', movein: 'key' } as const;

export function LeaseDetailsCard({ property, desktop, isDark }: { property: any; desktop?: boolean; isDark?: boolean }) {
  const P = apartmentDetailD3(!!isDark);
  const facts = listingFactsFromProperty(property);
  const items = leaseDetailItems(facts);
  const ne = netEffective(facts);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PriceHistoryRow[]>([]);
  const id = property?.id;
  useEffect(() => {
    let alive = true;
    fetchPriceHistory(id).then((r) => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [id]);
  const rent = Number(property?.price) || 0;
  const history = priceHistoryLines(rows, { rent, createdAt: property?.createdAt });
  const tile = isDark ? P.chip : '#F2F3F5';
  const lease = property?.leaseTerm ? leaseTermLabel(property.leaseTerm) : null;
  const moveIn = property?.availableDate ? formatFriendlyMoveInDate(property.availableDate) : null;
  const line = (k: string, v: string, testID: string, net = false) => (
    <View style={[st.lc, { borderBottomColor: P.border }, net && { backgroundColor: tile }]} testID={testID}>
      <Text style={[st.lck, { color: net ? P.ink : P.muted }, net && st.net]}>{k}</Text>
      <Text style={[st.lcv, { color: P.ink }, net && st.net]}>{v}</Text>
    </View>
  );
  return (
    <BatchCard isDark={isDark} desktop={desktop} testID="lease-details">
      <Text style={[st.title, { color: P.ink }]} accessibilityRole="header">Lease Details</Text>
      <View style={[st.grid, desktop && { flexDirection: 'row', gap: 10 }]}>
        {items.map((it) => (
          <View key={it.key} style={[st.tile, { backgroundColor: tile, borderColor: P.border }, desktop && { flex: 1 }]} testID={'lease-detail-' + it.key}>
            <View style={st.lkRow}>
              <BatchIcon name={ICON[it.key]} size={15} color={P.muted} />
              <Text style={[st.lk, { color: P.muted }]}>{it.label}</Text>
            </View>
            <Text style={[st.lv, { color: P.ink }]}>{it.value}</Text>
          </View>
        ))}
      </View>
      {rent > 0 ? (
        <View style={[st.pricing, { borderTopColor: P.border }]} testID="pricing-transparency">
          <View style={st.phead}>
            <Text style={[st.ptitle, { color: P.ink }]}>Pricing</Text>
            {history.length ? (
              <Pressable onPress={() => setOpen((v) => !v)} style={[st.toggle, { borderColor: isDark ? P.border : '#D1D5DB', backgroundColor: P.card }]} android_ripple={ripple}
                accessibilityRole="button" accessibilityLabel={open ? 'Hide Price History' : 'Show Price History'} accessibilityState={{ expanded: open }} {...({ 'aria-expanded': open } as any)} testID="price-history-toggle">
                <Text style={[st.toggleText, { color: P.ink }]}>{open ? 'Hide Price History' : 'Show Price History'}</Text>
                <BatchIcon name={open ? 'up' : 'down'} size={17} color={P.ink} />
              </Pressable>
            ) : null}
          </View>
          <View style={[st.calc, { borderColor: P.border }]} testID="lease-math">
            {line('Gross rent', money(rent) + '/mo', 'gross-rent')}
            {lease ? line('Lease term', lease, 'lease-term') : null}
            {moveIn ? line('Move-in', moveIn, 'lease-move-in') : null}
            {ne ? line('Concession', ne.concession, 'concession') : null}
            {ne ? line('Net effective', ne.netLabel, 'net-effective', true) : null}
            {ne ? <Text style={[st.formula, { color: P.ink2 }]} testID="lease-math-formula">{ne.formula}</Text> : null}
          </View>
          {open ? (
            <View style={{ marginTop: 8 }} testID="price-history">
              {history.map((h, i) => (
                <View key={i} style={[st.hist, { borderBottomColor: P.border }]}>
                  <Text style={[st.histK, { color: P.ink2 }]}>{h.label}</Text>
                  <Text style={[st.histV, { color: P.ink }]}>{h.value}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </BatchCard>
  );
}

const st = StyleSheet.create({
  title: { ...DISPLAY, fontSize: 18, fontWeight: '800' },
  grid: { marginTop: 12, gap: 8 },
  tile: { borderRadius: 12, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12, gap: 3, minWidth: 0 },
  lkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lk: { ...BODY, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  lv: { ...BODY, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  pricing: { marginTop: 14, borderTopWidth: 1, paddingTop: 12 },
  phead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  ptitle: { ...DISPLAY, fontSize: 16, fontWeight: '800' },
  toggle: { minHeight: TAP, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, overflow: 'hidden' },
  toggleText: { ...BODY, fontSize: 14, fontWeight: '700' },
  calc: { marginTop: 8, borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  lc: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: 1 },
  lck: { ...BODY, fontSize: 14, fontWeight: '600', flexShrink: 0 },
  lcv: { ...BODY, fontSize: 14, fontWeight: '700', textAlign: 'right', flexShrink: 1 },
  net: { fontSize: 15, fontWeight: '800' },
  formula: { ...BODY, fontSize: 14, lineHeight: 20, paddingVertical: 9, paddingHorizontal: 12 },
  hist: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, paddingHorizontal: 2, borderBottomWidth: 1 },
  histK: { ...BODY, fontSize: 14, flexShrink: 1 },
  histV: { ...BODY, fontSize: 14, fontWeight: '700' },
});

export default LeaseDetailsCard;
