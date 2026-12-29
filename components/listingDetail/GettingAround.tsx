import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, DISPLAY, MtaBullets } from './BatchPrimitives';
import { listingStations, spotlightPoint, stationLabel, type SpotlightListing } from '../../utils/areaSpotlight';
import { fetchNearestCitiBike, type CitiBikeDock } from '../../services/citiBikeService';
import { LocationMiniMap } from './LocationMiniMap';

/** Location & transit: Option A mini map (exact listing pin), else the "Getting around" rows. CitiBike shows walk time only (never live counts). */
export function GettingAround({ listing, desktop, isDark, fallbackLines }: { listing: SpotlightListing; desktop?: boolean; isDark?: boolean; fallbackLines?: string[] }) {
  const P = apartmentDetailD3(!!isDark);
  const stations = useMemo(() => listingStations(listing, 3), [listing]);
  const mapStations = useMemo(() => listingStations(listing, 6), [listing]);
  const point = spotlightPoint(listing);
  const lat = point && !point.approx ? point.lat : null;
  const lng = point && !point.approx ? point.lng : null;
  const [dock, setDock] = useState<CitiBikeDock | null>(null);
  useEffect(() => {
    setDock(null);
    if (lat == null || lng == null) return;
    let alive = true;
    fetchNearestCitiBike({ lat, lng }).then((d) => { if (alive) setDock(d); }).catch(() => {});
    return () => { alive = false; };
  }, [lat, lng]);
  const areaLines = !stations.length && fallbackLines?.length ? fallbackLines : [];
  if (lat != null && lng != null) {
    return <LocationMiniMap listingId={listing.id ?? null} origin={{ lat, lng }} stations={mapStations} dock={dock} desktop={desktop} isDark={isDark} />;
  }
  if (!stations.length && !areaLines.length && !dock) return null;
  return (
    <View style={st.wrap} testID="getting-around">
      <Text style={[st.head, { color: P.ink }]}>Getting around</Text>
      {stations.map((s) => (
        <View key={s.name} style={[st.row, { borderTopColor: P.border }]} testID="transit-stop-row">
          {s.lines.length ? <MtaBullets lines={s.lines} max={desktop ? 5 : 3} /> : <BatchIcon name="transit" size={20} color={P.ink} />}
          <Text style={[st.name, { color: P.ink }]}>{stationLabel(s.name, s.lines)}</Text>
        </View>
      ))}
      {areaLines.length ? (
        <View style={[st.row, { borderTopColor: P.border }]} testID="transit-stop-row">
          <MtaBullets lines={areaLines} max={4} />
          <Text style={[st.name, { color: P.ink }]}>Lines in this area</Text>
        </View>
      ) : null}
      {dock ? (
        <View style={[st.row, { borderTopColor: P.border }]} testID="location-citibike">
          <View style={st.bike}><BatchIcon name="bike" size={15} strokeWidth={2.2} /></View>
          <Text style={[st.name, { color: P.ink }]}>CitiBike{desktop ? ' · ' + dock.time.label : <Text style={[st.when, { color: P.muted }]}>{' · ' + dock.time.label}</Text>}</Text>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: 14, gap: 2 },
  head: { ...DISPLAY, fontSize: 15, fontWeight: '800', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingVertical: 6, borderTopWidth: 1 },
  name: { ...BODY, flex: 1, minWidth: 0, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  when: { ...BODY, fontSize: 14, fontWeight: '500' },
  bike: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#111111', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
});

export default GettingAround;
