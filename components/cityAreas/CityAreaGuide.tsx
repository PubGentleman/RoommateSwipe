import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import {
  cityAreaPath, getCityArea, getCityMarket,
  type CityAreaConfig,
} from '../../constants/cityAreas';
import { BOROUGH_INDEX_NEIGHBORHOODS, BOROUGH_DETAIL_NEIGHBORHOODS, BOROUGH_CARD_PHOTOS } from '../../constants/boroughHighlights';
import { FONT_BODY } from '../../screens/web/marketing/_shell';
import {
  B3, B3_PHOTOS, B3Container, B3Display, B3Lead, B3Sub, B3H2, B3H3, B3Pill, B3Button, B3Card, B3Grid, B3Hero, B3CoralBand, B3Chip, B3Link, useB3Width,
} from '../../screens/web/marketing/_batch3';

/** Minimum tap target: 48dp on Android, 44 elsewhere. */
export const CITY_AREA_TAP = Platform.OS === 'android' ? 48 : 44;

export type CityAreaGuideNav = {
  openHub: () => void;
  openArea: (slug: string) => void;
  /** Opens the listing feed filtered by this search text. */
  browse: (query: string) => void;
  /** Opens roommate search filtered by this search text (Batch 3). Falls back to browse when absent. */
  roommates?: (query: string) => void;
  /** "List your place" (Batch 3). */
  listPlace?: () => void;
};

/**
 * Lean borough pages (Redesign Batch 3, P08 /boroughs and P09 /boroughs/:slug).
 * Hero + boroughs + neighborhood chips + listings/roommates/host CTAs. No guide essays (V2 parked).
 */
export default function CityAreaGuide({ slug, nav, native }: { slug?: string | null; nav: CityAreaGuideNav; native?: boolean }) {
  const market = getCityMarket();
  const area = slug ? getCityArea(slug) : null;
  const { mobile } = useB3Width();
  const discoverHref = (q: string, tab?: string) => `/discover?q=${encodeURIComponent(q)}${tab ? `&tab=${tab}` : ''}`;
  const roommates = (q: string) => (nav.roommates ? nav.roommates(q) : nav.browse(q));

  if (area) {
    const name = area.name;
    const hoods = BOROUGH_DETAIL_NEIGHBORHOODS[area.slug] ?? area.neighborhoods;
    const heroPhoto = BOROUGH_CARD_PHOTOS[area.slug] ?? B3_PHOTOS.skyline;
    const others = market.areas.filter((a) => a.slug !== area.slug);
    return (
      <B3Container>
        <B3Link label={`← All ${market.cityShortName} ${market.areaTermPlural.toLowerCase()}`} href={cityAreaPath()} onPress={nav.openHub} testID="borough-back" />
        <B3Hero photo={{ src: heroPhoto.src, alt: area.slug === Object.keys(BOROUGH_DETAIL_NEIGHBORHOODS)[0] ? B3_PHOTOS.brownstoneStreet.alt : heroPhoto.alt }} testID="borough-hero">
          <B3Pill label={`${name} · ${market.cityShortName}`} tone="coral" />
          <B3Display color="#FFFFFF">{`${name} rooms, apartments & roommates.`}</B3Display>
          <B3Lead color="rgba(255,255,255,0.92)" style={{ maxWidth: 620 }}>{`Browse open spaces or connect with roommates searching in ${name}. Free to start for hosts and renters.`}</B3Lead>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            <B3Button label={`Browse ${name} listings`} href={discoverHref(name)} onPress={() => nav.browse(name)} testID="borough-browse" />
            <B3Button label={`Find ${name} roommates`} variant="outline" style={{ backgroundColor: '#FFFFFF' }} href={discoverHref(name, 'roommates')} onPress={() => roommates(name)} testID="borough-roommates" />
          </View>
        </B3Hero>

        <B3Card testID="borough-neighborhoods">
          <B3H2>{`Neighborhoods in ${name}`}</B3H2>
          <B3Sub>Tap any neighborhood to filter live listings and roommate searches.</B3Sub>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {hoods.map((h) => (
              <B3Chip key={h} white label={`${h} →`} accessibilityLabel={h} href={discoverHref(h)} onPress={() => nav.browse(h)} />
            ))}
          </View>
        </B3Card>

        <B3CoralBand testID="borough-host-band">
          <B3H2>{`Have a room or apartment in ${name}?`}</B3H2>
          <Text style={[{ fontSize: 16, lineHeight: 24, color: B3.ink }, FONT_BODY]}>List your space in minutes and message NYC renters directly — no broker fees.</Text>
          {nav.listPlace ? <B3Button label="List your place" variant="dark" href="/signup" onPress={nav.listPlace} /> : null}
        </B3CoralBand>

        <View style={{ gap: 10 }}>
          <Text style={[{ fontSize: 15, fontWeight: '700', color: B3.ink }, FONT_BODY]}>{`Explore other ${market.cityShortName} ${market.areaTermPlural.toLowerCase()}`}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {others.map((a) => (
              <B3Chip key={a.slug} white label={a.name} href={cityAreaPath(a.slug)} onPress={() => nav.openArea(a.slug)} />
            ))}
          </View>
        </View>
      </B3Container>
    );
  }

  return (
    <B3Container>
      <B3Hero photo={B3_PHOTOS.skyline} minHeight={native || mobile ? 240 : 300} testID="boroughs-hero">
        <B3Pill label={`5 ${market.cityShortName} ${market.areaTermPlural.toLowerCase()} · 18+`} tone="coral" />
        <B3Display color="#FFFFFF">{`Explore ${market.cityShortName} by ${market.areaTerm.toLowerCase()}.`}</B3Display>
        <B3Lead color="rgba(255,255,255,0.92)" style={{ maxWidth: 620 }}>Pick a borough or jump straight into a neighborhood to see open rooms, apartments, and roommates.</B3Lead>
      </B3Hero>
      <B3Grid cols={3}>
        {[...market.areas].sort((x, y) => Object.keys(BOROUGH_INDEX_NEIGHBORHOODS).indexOf(x.slug) - Object.keys(BOROUGH_INDEX_NEIGHBORHOODS).indexOf(y.slug)).map((a: CityAreaConfig) => {
          const photo = BOROUGH_CARD_PHOTOS[a.slug];
          const hoods = BOROUGH_INDEX_NEIGHBORHOODS[a.slug] ?? a.neighborhoods.slice(0, 5);
          return (
            <View key={a.slug} testID={`borough-card-${a.slug}`} style={{ flexGrow: 1, backgroundColor: B3.surface, borderRadius: 16, borderWidth: 1, borderColor: B3.line, overflow: 'hidden' }}>
              <Pressable accessibilityRole="link" accessibilityLabel={a.name} {...(Platform.OS === 'web' ? ({ href: cityAreaPath(a.slug) } as any) : {})}
                onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } nav.openArea(a.slug); }}>
                {photo ? <Image source={photo.src} alt={photo.alt} accessibilityLabel={photo.alt} contentFit="cover" style={{ width: '100%', height: 180 }} /> : null}
              </Pressable>
              <View style={{ padding: 18, gap: 12, flex: 1 }}>
                <Pressable accessibilityRole="link" accessibilityLabel={`${a.name} ${market.areaTermPlural.toLowerCase()}`} {...(Platform.OS === 'web' ? ({ href: cityAreaPath(a.slug) } as any) : {})}
                  onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } nav.openArea(a.slug); }} style={{ minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start' }}>
                  <B3H3>{a.name}</B3H3>
                </Pressable>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {hoods.map((h) => (
                    <B3Chip key={h} label={h} href={discoverHref(h)} onPress={() => nav.browse(h)} />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 'auto' as any, paddingTop: 6 }}>
                  <B3Button size="sm" label="Browse listings" href={discoverHref(a.name)} onPress={() => nav.browse(a.name)} />
                  <B3Button size="sm" label="Roommates" variant="outline" href={discoverHref(a.name, 'roommates')} onPress={() => roommates(a.name)} />
                </View>
              </View>
            </View>
          );
        })}
      </B3Grid>
    </B3Container>
  );
}
