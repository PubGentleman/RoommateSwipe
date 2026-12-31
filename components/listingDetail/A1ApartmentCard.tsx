import { BoostedBadge } from '../boost/BoostKit';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ListingPhoto } from '../ListingPhoto';
import { nextPhotoIndex } from '../CardPhotoCarousel';
import { normalizeCardPhotos } from '../../utils/cardHostIdentity';
import { buildListingShareUrl, formatPerPersonSplit } from '../../utils/apartmentCardMeta';
import { cardAddressLine, cardConcession, money } from '../../utils/listingFacts';
import { listingStations, type SpotlightListing } from '../../utils/areaSpotlight';
import { isWholeUnit } from '../../utils/wholeApartment';
import { APT_D3_CARD_SHADOW, apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, DISPLAY, MtaBullets, ripple } from './BatchPrimitives';
import { SharedHomeHostLivesHereChip, SharedHomePreferencePublicBadge } from '../SharedLivingGenderPrefControl';
import { formatSharedHomePreferenceChip } from '../../constants/sharedLivingGenderPref';

export interface A1CardData extends SpotlightListing {
  id: string;
  title?: string | null;
  photos?: unknown;
  photo?: string | null;
  rent: number;
  priceLabel?: string | null;
  perRoomPrice?: boolean;
  bedrooms?: number | null;
  bathrooms?: number | null;
  sqft?: number | null;
  whole: boolean;
  roomLabel?: string | null;
  roomType?: string | null;
  roomTypeRaw?: string | null;
  listingType?: string | null;
  address?: string | null;
  amenities?: unknown[] | null;
  description?: string | null;
  noFee?: boolean | null;
  brokerFee?: number | null;
  boosted?: boolean;
  /** Boost vs Super: expiry of the live listing boost, for the "Boosted · 2d left" pill. */
  boostExpiresAt?: string | null;
  hostLivesIn?: boolean | null;
  liveInAttested?: boolean;
  liveInPrefSuspended?: boolean;
  sharedHomeGenderPref?: string | null;
}

// Only the sanitized preference mapped for an attested shared-home listing reaches the card.
export function a1SharedHomeFromListing(p: any): Pick<A1CardData, 'hostLivesIn' | 'liveInAttested' | 'liveInPrefSuspended' | 'sharedHomeGenderPref'> {
  if (!p || isWholeUnit(p) || !p.sharedHomeGenderPref) return {};
  const listingType = p.listing_type ?? p.listingType;
  if (!formatSharedHomePreferenceChip({
    listingType,
    liveInAttested: p.liveInAttested,
    hostLivesIn: p.hostLivesIn,
    liveInPrefSuspended: p.liveInPrefSuspended,
    preferredTenantGender: p.sharedHomeGenderPref,
  })) return {};
  return {
    hostLivesIn: true,
    liveInAttested: true,
    liveInPrefSuspended: false,
    sharedHomeGenderPref: p.sharedHomeGenderPref,
  };
}

export function a1FromProperty(p: any, roomsPrice?: string | null): A1CardData {
  const whole = isWholeUnit(p);
  return {
    id: p.id, title: p.title, photos: p.photos, photo: p.images?.[0], rent: Number(p.price) || 0,
    priceLabel: roomsPrice || null, perRoomPrice: !!roomsPrice,
    bedrooms: p.bedroomsNum ?? p.bedrooms, bathrooms: p.bathrooms, sqft: p.sqft, whole,
    roomLabel: p.roomType === 'shared_room' ? 'Shared room' : 'Private room',
    roomType: p.roomType, roomTypeRaw: p.roomTypeRaw, listingType: p.listing_type,
    address: p.address, neighborhood: p.neighborhood, city: p.city, coordinates: p.coordinates, transitInfo: p.transitInfo,
    amenities: p.amenities, description: p.description, noFee: p.noFee ?? p.no_fee, brokerFee: p.brokerFee ?? p.broker_fee,
    boosted: !!(p.listingBoost?.isActive && new Date(p.listingBoost.expiresAt) > new Date()),
    boostExpiresAt: p.listingBoost?.expiresAt ?? null,
    ...a1SharedHomeFromListing(p),
  };
}

export async function copyListingLink(id: string): Promise<boolean> {
  try { await Clipboard.setStringAsync(buildListingShareUrl(id)); return true; } catch { return false; }
}

export function cardSubwayLines(l: SpotlightListing): string[] {
  return [...new Set(listingStations(l, 4).flatMap((s) => s.lines))];
}

const DISCOVER_CARD_CSS = [
  '@media (min-width: 1024px) and (hover: hover) and (pointer: fine) {',
  '[data-discover-card="true"] [data-testid="carousel-prev"], [data-discover-card="true"] [data-testid="carousel-next"] { opacity: 0 !important; pointer-events: none !important; }',
  ['[data-discover-card="true"]:hover', '[data-discover-card="true"]:has(:focus-visible)']
    .flatMap((s) => [s + ' [data-testid="carousel-prev"]', s + ' [data-testid="carousel-next"]']).join(', ')
    + ' { opacity: 1 !important; pointer-events: auto !important; }',
  '}',
].join('\n');
function ensureDiscoverCardStyles() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.getElementById('discover-card-carousel-css')) return;
  const el = document.createElement('style');
  el.id = 'discover-card-carousel-css';
  el.textContent = DISCOVER_CARD_CSS;
  document.head.appendChild(el);
}

function A1Carousel({ photos, desktop, onOpen, label, height, discover = false }: { photos: string[]; desktop: boolean; onOpen: () => void; label: string; height?: number; discover?: boolean }) {
  const [index, setIndex] = useState(0);
  const [w, setW] = useState(0);
  const key = photos.join('|');
  const ref = useRef<ScrollView>(null);
  useEffect(() => { setIndex(0); ref.current?.scrollTo({ x: 0, animated: false }); }, [key]);
  const n = photos.length;
  const i = n ? Math.min(index, n - 1) : 0;
  const h = height ?? (desktop ? 250 : 220);
  const step = (d: number) => (e: any) => { e?.stopPropagation?.(); setIndex((c) => nextPhotoIndex(c, d, n)); };
  return (
    <View style={[st.photo, { height: h }]} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} testID="photo-carousel">
      {!desktop && n > 1 && w > 0 ? (
        <ScrollView ref={ref} horizontal pagingEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32}
          onScroll={(e) => { const x = Math.round(e.nativeEvent.contentOffset.x / w); if (x !== i && x >= 0 && x < n) setIndex(x); }}
          style={StyleSheet.absoluteFill}>
          {photos.map((u, k) => (
            <Pressable key={k} onPress={onOpen} style={{ width: w, height: h }} accessibilityRole="button" accessibilityLabel={label}>
              {Math.abs(k - i) <= 1 ? <ListingPhoto uri={u} style={st.fill} discoverPlaceholder={discover} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <Pressable onPress={onOpen} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={label}>
          <ListingPhoto uri={photos[i]} style={st.fill} discoverPlaceholder={discover} />
        </Pressable>
      )}
      {n > 1 ? (
        <>
          {desktop ? (
            <>
              <Pressable onPress={step(-1)} style={[st.arrow, { left: 10 }]} accessibilityRole="button" accessibilityLabel="Previous photo" testID="carousel-prev"><BatchIcon name="left" size={20} strokeWidth={2.4} /></Pressable>
              <Pressable onPress={step(1)} style={[st.arrow, { right: 10 }]} accessibilityRole="button" accessibilityLabel="Next photo" testID="carousel-next"><BatchIcon name="right" size={20} strokeWidth={2.4} /></Pressable>
            </>
          ) : null}
          {w > 0 && w < 240 ? null : <View style={st.dots} pointerEvents="none" testID="carousel-dots">
            {Array.from({ length: Math.min(n, 5) }, (_, k) => {
              const start = Math.min(Math.max(0, i - 2), Math.max(0, n - 5));
              return <View key={k} style={[st.dot, start + k === i && st.dotOn]} />;
            })}
          </View>}
          <View style={st.count} pointerEvents="none" testID="photo-counter"><Text style={st.countText}>{i + 1} / {n}</Text></View>
        </>
      ) : null}
    </View>
  );
}

export interface A1ApartmentCardProps {
  data: A1CardData;
  desktop?: boolean;
  isDark?: boolean;
  saved: boolean;
  onOpen: () => void;
  onSave: () => void;
  onPrimary: () => void;
  primaryLabel?: string;
  primaryDone?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  saveTestID?: string;
  primaryTestID?: string;
  /** Contextual extras only (fit-sort reason, group shortlist). */
  extra?: React.ReactNode;
  photoHeight?: number;
  /** Web Discover: hover/focus carousel arrows and Designer photo placeholder. */
  discover?: boolean;
  /** When set (signed-in renter), the Copy link action opens share options (Copy link / Share to group). Layout unchanged. */
  onCopyLink?: (listing: { id: string; title?: string | null; rent?: number | null; neighborhood?: string | null; city?: string | null }) => void;
}

export function A1ApartmentCard({ data: d, desktop = false, isDark = false, saved, onOpen, onSave, onPrimary, primaryLabel, primaryDone, style, testID, saveTestID, primaryTestID, extra, photoHeight, onCopyLink, discover = false }: A1ApartmentCardProps) {
  const P = apartmentDetailD3(isDark);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const [w, setW] = useState(0);
  const timer = useRef<any>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const discoverWeb = discover && Platform.OS === 'web';
  useEffect(() => { if (discoverWeb) ensureDiscoverCardStyles(); }, [discoverWeb]);
  const photos = normalizeCardPhotos(d.photos, d.photo ?? undefined);
  const per = formatPerPersonSplit({ monthlyRent: d.rent, bedroomsNum: d.bedrooms, roomType: d.roomType, roomTypeRaw: d.roomTypeRaw, listingType: d.listingType, perRoomPrice: d.perRoomPrice });
  const promo = cardConcession({ rent: d.rent, amenities: d.amenities, description: d.description, noFee: d.noFee, brokerFee: d.brokerFee });
  const lines = useMemo(() => cardSubwayLines(d), [d.lat, d.lng, d.coordinates, d.neighborhood, d.transitInfo]);
  const addr = cardAddressLine(d.address, d.neighborhood, d.city);
  const tight = w > 0 && w < 340;
  const mini = w > 0 && w < 260;
  const compact = w > 0 && w < 400;
  const label = 'Open ' + (d.title || d.neighborhood || 'listing');
  const primary = primaryLabel || "I'm interested";
  const copy = async () => {
    if (onCopyLink) { onCopyLink({ id: d.id, title: d.title, rent: d.rent, neighborhood: (d as any).neighborhood, city: (d as any).city }); return; }
    const ok = await copyListingLink(d.id);
    setCopied(ok ? 'ok' : 'fail');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1800);
  };
  const spec = (icon: string | null, text: string) => (
    <View style={st.spec}>{icon ? <BatchIcon name={icon} size={16} color={P.muted} /> : null}<Text style={[st.specText, { color: P.ink2 }]} numberOfLines={1}>{text}</Text></View>
  );
  const beds = d.bedrooms;
  return (
    <View style={[st.outer, { backgroundColor: P.card }, style]} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} testID={testID || 'apartment-card'}>
      <View style={[st.inner, { borderColor: isDark ? P.border : '#E5E7EB' }]} testID="apartment-card" {...(discoverWeb ? ({ dataSet: { discoverCard: 'true' } } as any) : {})}>
        <A1Carousel photos={photos} desktop={desktop} onOpen={onOpen} label={label} height={photoHeight} discover={discoverWeb} />
        <Pressable onPress={onOpen} style={[st.body, compact && { paddingHorizontal: 14 }, tight && { paddingHorizontal: 12 }, mini && { paddingHorizontal: 10, paddingVertical: 10 }]} accessibilityRole="button" accessibilityLabel={label + ', ' + (d.priceLabel || money(d.rent) + '/mo')}>
          <View style={[st.line1, compact && { columnGap: 8 }]} testID="card-line-price">
            <Text style={[st.price, { color: P.ink }, mini && { fontSize: 18, lineHeight: 23 }]} testID={d.perRoomPrice ? 'card-rooms-from-' + d.id : 'card-price'}>
              {d.perRoomPrice || !(d.rent > 0) ? (d.priceLabel || 'Price on request') : <>{money(d.rent)}<Text style={[st.per, { color: P.muted }]}>/mo</Text></>}
            </Text>
            {per ? <View style={[st.pill, { backgroundColor: P.softCoral }, compact && { paddingHorizontal: 8 }]} testID={'card-per-person-' + d.id}><Text style={[st.pillText, { color: P.link }]} numberOfLines={1}>{per.label}</Text></View> : null}
            {promo ? <Text style={[st.promo, { color: P.dealGreen }]} numberOfLines={1} testID="card-concession">{promo}</Text> : null}
          </View>
          <View style={[st.line2, mini && { flexWrap: 'wrap' }]} testID="card-line-specs">
            <View style={[st.specs, mini && { flexBasis: '100%' }]} testID="card-specs">
              {d.whole ? (beds != null ? spec('bed', beds === 0 ? 'Studio' : beds + ' bed') : null) : spec('bed', d.roomLabel || 'Room')}
              {d.bathrooms != null && d.bathrooms > 0 ? spec('bath', d.bathrooms + ' bath') : null}
              {d.sqft ? spec(null, Number(d.sqft).toLocaleString('en-US') + ' sqft') : null}
            </View>
            <MtaBullets lines={lines} max={tight ? 1 : 2} testID="card-subway-bullets" />
          </View>
          {addr ? (
            <View style={st.line3} testID="card-line-address">
              <BatchIcon name="pin" size={15} color={P.muted} />
              <Text style={[st.addr, { color: P.muted }]} numberOfLines={1}>{addr}</Text>
              {d.boosted ? <View testID="card-boosted"><BoostedBadge msLeft={d.boostExpiresAt ? new Date(d.boostExpiresAt).getTime() - Date.now() : null} /></View> : null}
            </View>
          ) : d.boosted ? (
            <View style={st.line3} testID="card-line-address">
              <View testID="card-boosted"><BoostedBadge msLeft={d.boostExpiresAt ? new Date(d.boostExpiresAt).getTime() - Date.now() : null} /></View>
            </View>
          ) : null}
          {!d.whole && formatSharedHomePreferenceChip({
            listingType: d.listingType, liveInAttested: d.liveInAttested, hostLivesIn: d.hostLivesIn,
            liveInPrefSuspended: d.liveInPrefSuspended, preferredTenantGender: d.sharedHomeGenderPref,
          }) ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }} testID="card-shared-home-preference">
              <SharedHomePreferencePublicBadge
                listingType={d.listingType}
                liveInAttested={d.liveInAttested}
                hostLivesIn={d.hostLivesIn}
                liveInPrefSuspended={d.liveInPrefSuspended}
                preferredTenantGender={d.sharedHomeGenderPref}
                showFootnote={false}
              />
              <SharedHomeHostLivesHereChip />
            </View>
          ) : null}
        </Pressable>
        {extra ? <View style={st.extra}>{extra}</View> : null}
        <View style={[st.strip, { borderTopColor: P.border }]} testID="card-action-strip">
          <Pressable onPress={onSave} style={[st.act, { flexGrow: 0.85 }]} android_ripple={ripple} accessibilityRole="button" accessibilityLabel={saved ? 'Saved' : 'Save'} accessibilityState={{ selected: saved }} testID={saveTestID || 'card-save'}>
            <BatchIcon name="heart" size={16} color={saved ? '#FF5A4A' : P.ink} fill={saved ? '#FF5A4A' : 'none'} />
            {mini ? null : <Text style={[st.actText, { color: saved ? P.link : P.ink }]} numberOfLines={1}>{saved ? 'Saved' : 'Save'}</Text>}
          </Pressable>
          <Pressable onPress={copy} style={[st.act, st.div, { borderLeftColor: P.border, flexGrow: 1.2 }]} android_ripple={ripple} accessibilityRole="button" accessibilityLabel={copied === 'ok' ? 'Link copied' : 'Copy link'} testID="card-copy-link">
            <BatchIcon name={copied === 'ok' ? 'check' : 'link'} size={16} color={P.ink} />
            {mini ? null : <Text style={[st.actText, { color: P.ink }]} numberOfLines={1}>{copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Retry' : 'Copy link'}</Text>}
          </Pressable>
          <Pressable onPress={onPrimary} style={[st.act, st.div, { borderLeftColor: P.border, flexGrow: 1.55 }]} android_ripple={ripple} accessibilityRole="button" accessibilityLabel={primary} testID={primaryTestID || 'card-request-tour'}>
            {mini ? null : <Text style={[st.actText, { color: primaryDone ? P.interestedInk : P.link, fontWeight: '800' }]} numberOfLines={1}>{primary}</Text>}
            {tight && !mini ? null : <BatchIcon name={primaryDone ? 'check' : 'arrow'} size={16} color={primaryDone ? P.interestedInk : P.link} strokeWidth={2.4} />}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  outer: { borderRadius: 16, minWidth: 0, ...APT_D3_CARD_SHADOW },
  inner: { flexGrow: 1, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  photo: { width: '100%', backgroundColor: '#E4E6EB', overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  arrow: { position: 'absolute', top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  dots: { position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.6)' },
  dotOn: { backgroundColor: '#FFFFFF', width: 14 },
  count: { position: 'absolute', right: 10, bottom: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  countText: { ...BODY, fontSize: 14, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.2 },
  body: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  line1: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 8, minWidth: 0 },
  price: { ...DISPLAY, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.3, flexShrink: 1 },
  per: { ...BODY, fontSize: 14, fontWeight: '600', letterSpacing: 0 },
  pill: { minHeight: 26, justifyContent: 'center', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, maxWidth: '100%' },
  pillText: { ...BODY, fontSize: 14, lineHeight: 18, fontWeight: '700' },
  promo: { ...BODY, marginLeft: 'auto', fontSize: 14, lineHeight: 20, fontWeight: '800' },
  line2: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 },
  specs: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 4 },
  spec: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  specText: { ...BODY, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  line3: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  addr: { ...BODY, flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  boost: { ...BODY, fontSize: 14, lineHeight: 20, fontWeight: '800', flexShrink: 0 },
  extra: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  strip: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, marginTop: 'auto' },
  act: { flexBasis: 0, flexShrink: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4, overflow: 'hidden', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  div: { borderLeftWidth: 1 },
  actText: { ...BODY, fontSize: 14, lineHeight: 18, fontWeight: '700', flexShrink: 1 },
});

export default A1ApartmentCard;
