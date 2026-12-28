import React, { useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '../VectorIcons';
import {
  cityAreaPath, cityAreaSearchTerm, getCityArea, getCityMarket,
  type CityAreaConfig, type CityAreaPhoto, type CityAreaSpotKind, type CityMarketConfig, type CityTransitLine,
} from '../../constants/cityAreas';
import { cityAreaPhotoSource } from './cityAreaPhotos';
import { Body, Btn, Card, CARD_SHADOW, Eyebrow, FONT_BODY, H1, H2, H3, H4, Lead, M, Section } from '../../screens/web/marketing/_shell';
import CityAreaMapCanvas from './CityAreaMapCanvas';

/** Minimum tap target: 48dp on Android, 44 elsewhere. */
export const CITY_AREA_TAP = Platform.OS === 'android' ? 48 : 44;

export type CityAreaGuideNav = {
  openHub: () => void;
  openArea: (slug: string) => void;
  /** Opens the listing feed filtered by this search text. */
  browse: (query: string) => void;
};

const SPOT_META: Record<CityAreaSpotKind, { label: string; icon: any }> = {
  park: { label: 'Park', icon: 'sun' },
  dining: { label: 'Dining', icon: 'coffee' },
  transit: { label: 'Transit', icon: 'navigation' },
  landmark: { label: 'Landmark', icon: 'flag' },
};

function AreaLink({ href, onPress, label, children, style, testID }: { href: string; onPress: () => void; label: string; children: React.ReactNode; style?: any; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      {...(Platform.OS === 'web' ? ({ href } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onPress(); }}
      style={({ pressed }) => [{ minHeight: CITY_AREA_TAP, opacity: pressed ? 0.85 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

function AreaPhoto({ photo, height, aspect, radius = 16, style, testID }: { photo: CityAreaPhoto; height?: number; aspect?: number; radius?: number; style?: any; testID?: string }) {
  return (
    <View testID={testID} style={[{ width: '100%', ...(height ? { height } : { aspectRatio: aspect || 16 / 10 }), borderRadius: radius, overflow: 'hidden', backgroundColor: M.bg3 }, style]}>
      <Image source={cityAreaPhotoSource(photo.asset)} alt={photo.alt} accessibilityLabel={photo.alt} contentFit="cover" transition={150} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}

function TransitBadges({ lines, extras, system }: { lines: CityTransitLine[]; extras?: string[]; system: string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} accessibilityLabel={`${system} lines: ${lines.map((l) => l.name || l.code).join(', ')}`}>
      {lines.map((l) => (
        <View key={l.code} style={{ minWidth: 28, height: 28, paddingHorizontal: l.code.length > 1 ? 8 : 0, borderRadius: 14, backgroundColor: l.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[{ color: l.fg, fontSize: 14, fontWeight: '800' }, FONT_BODY]}>{l.code}</Text>
        </View>
      ))}
      {(extras || []).map((x) => (
        <View key={x} style={{ minHeight: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: M.bg3, justifyContent: 'center' }}>
          <Text style={[{ color: M.ink, fontSize: 14, fontWeight: '600' }, FONT_BODY]}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

function Chip({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Browse ${label} listings`}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: CITY_AREA_TAP, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: M.outline, backgroundColor: M.bg, justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
    >
      <Text style={[{ fontSize: 14, fontWeight: '600', color: M.ink }, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

function Tag({ label }: { label: string }) {
  return (
    <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: M.bg3 }}>
      <Text style={[{ fontSize: 14, fontWeight: '500', color: M.ink }, FONT_BODY]}>{label}</Text>
    </View>
  );
}

function useLayout() {
  const { width } = useWindowDimensions();
  return { width, mobile: width < 768, wide: width >= 1024 };
}

function AreaCard({ market, area, nav, compact }: { market: CityMarketConfig; area: CityAreaConfig; nav: CityAreaGuideNav; compact?: boolean }) {
  const href = cityAreaPath(area.slug, market.citySlug);
  const open = () => nav.openArea(area.slug);
  if (compact) {
    return (
      <AreaLink href={href} onPress={open} label={`Open the ${area.name} guide`} testID={`city-area-card-${area.slug}`}
        style={{ flex: 1, backgroundColor: M.bg, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: M.hairline, ...CARD_SHADOW }}>
        <AreaPhoto photo={area.photo} aspect={16 / 10} radius={0} />
        <View style={{ padding: 16, gap: 6 }}>
          <H3>{area.name}</H3>
          <Body>{area.tagline}</Body>
        </View>
      </AreaLink>
    );
  }
  return (
    <View testID={`city-area-card-${area.slug}`} style={{ flex: 1, backgroundColor: M.bg, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: M.hairline, ...CARD_SHADOW }}>
      <AreaLink href={href} onPress={open} label={`Open the ${area.name} guide`}>
        <AreaPhoto photo={area.photo} aspect={compact ? 16 / 10 : 16 / 9} radius={0} />
      </AreaLink>
      <View style={{ padding: compact ? 16 : 22, gap: compact ? 8 : 14, flexGrow: 1 }}>
        <AreaLink href={href} onPress={open} label={`${area.name} guide`} style={{ justifyContent: 'center' }}>
          <H3>{area.name}</H3>
        </AreaLink>
        <Body>{compact ? area.tagline : area.summary}</Body>
        {compact ? null : (
          <>
            <TransitBadges lines={area.transitLines} extras={area.transitExtras} system={market.transitSystemLabel} />
            <Body style={{ color: M.ink }}><Text style={{ fontWeight: '700' }}>Neighborhoods: </Text>{area.neighborhoods.slice(0, 5).join(', ')}</Body>
            <Body style={{ color: M.ink }}><Text style={{ fontWeight: '700' }}>Housing: </Text>{area.housingStyles.join(', ')}</Body>
            <Body style={{ color: M.ink }}><Text style={{ fontWeight: '700' }}>Nearby: </Text>{area.nearbySpots.filter((s) => s.kind === 'park' || s.kind === 'landmark').slice(0, 3).map((s) => s.name).join(', ')}</Body>
            <View style={{ flexGrow: 1 }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
              <Btn label={`Browse ${area.name} listings`} onPress={() => nav.browse(cityAreaSearchTerm(area))} />
              <Btn label="View guide" variant="outline" onPress={open} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Grid({ cols, gap = 24, centerLast, children }: { cols: number; gap?: number; centerLast?: boolean; children: React.ReactNode[] }) {
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < children.length; i += cols) rows.push(children.slice(i, i + cols));
  return (
    <View style={{ gap }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap, alignItems: 'stretch' }}>
          {centerLast && row.length < cols ? <View style={{ flex: (cols - row.length) / 2 }} /> : null}
          {row.map((child, j) => <View key={j} style={{ flex: 1, minWidth: 0 }}>{child}</View>)}
          {centerLast
            ? (row.length < cols ? <View style={{ flex: (cols - row.length) / 2 }} /> : null)
            : Array.from({ length: cols - row.length }).map((_, j) => <View key={`f${j}`} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  );
}

function TransitGuide({ market }: { market: CityMarketConfig }) {
  const { mobile } = useLayout();
  const g = market.transitGuide;
  return (
    <Section bg={M.bg} pad={64}>
      <View testID="city-transit-guide">
        <Eyebrow>Transit</Eyebrow>
        <H2 style={{ marginTop: 14 }}>{g.title}</H2>
        <Lead style={{ marginTop: 10, maxWidth: 640 }}>{g.lead}</Lead>
        <View style={{ marginTop: 32 }}>
          <Grid cols={mobile ? 1 : Math.min(3, g.modes.length)} gap={mobile ? 28 : 24}>
            {g.modes.map((m) => (
              <View key={m.id} style={{ gap: 10 }}>
                <AreaPhoto photo={m.photo} aspect={16 / 10} style={{ marginBottom: 6 }} />
                <H3>{m.title}</H3>
                <Body>{m.body}</Body>
              </View>
            ))}
          </Grid>
        </View>
      </View>
    </Section>
  );
}

function AreaMap({ area }: { area: CityAreaConfig }) {
  const { wide } = useLayout();
  const [selected, setSelected] = useState<string | null>(null);
  const spots = area.nearbySpots;

  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 20, marginTop: 24 }}>
      <View testID="city-area-map" style={{ flex: wide ? 1.6 : undefined, height: wide ? 440 : 320, borderRadius: 16, overflow: 'hidden', backgroundColor: M.bg3, zIndex: 0 }}>
        <CityAreaMapCanvas area={area} selected={selected} onSelect={setSelected} />
      </View>
      <Card style={{ flex: wide ? 1 : undefined, padding: 12, gap: 2 }}>
        {spots.map((s, i) => {
          const on = s.id === selected;
          const meta = SPOT_META[s.kind];
          return (
            <Pressable
              key={s.id}
              testID={`city-area-spot-${s.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${s.name}, ${meta.label} in ${s.neighborhood}`}
              onPress={() => setSelected(on ? null : s.id)}
              style={{ minHeight: Math.max(CITY_AREA_TAP, 56), flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: on ? M.primaryLight : 'transparent' }}
            >
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: M.primary, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[{ fontSize: 14, fontWeight: '800', color: M.ink }, FONT_BODY]}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[{ fontSize: 15, fontWeight: '700', color: M.ink }, FONT_BODY]}>{s.name}</Text>
                <Text style={[{ fontSize: 14, color: M.ink2 }, FONT_BODY]}>{meta.label} · {s.neighborhood}</Text>
              </View>
              <Feather name={meta.icon} size={16} color={M.ink2} />
            </Pressable>
          );
        })}
      </Card>
    </View>
  );
}

function Hub({ market, nav }: { market: CityMarketConfig; nav: CityAreaGuideNav }) {
  const { mobile } = useLayout();
  return (
    <View testID="city-areas-hub">
      <Section bg={M.bg2} pad={64}>
        <Eyebrow>{market.cityShortName} {market.areaTermPlural} guide</Eyebrow>
        <H1 style={{ marginTop: 14 }}>{market.hubTitle}</H1>
        <Lead style={{ marginTop: 12, maxWidth: 640 }}>{market.hubLead}</Lead>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 24 }}>
          {market.areas.map((a) => (
            <AreaLink key={a.slug} href={cityAreaPath(a.slug, market.citySlug)} onPress={() => nav.openArea(a.slug)} label={a.name}
              style={{ paddingHorizontal: 16, borderRadius: 999, backgroundColor: M.bg, borderWidth: 1.5, borderColor: M.outline, justifyContent: 'center' }}>
              <Text style={[{ fontSize: 14, fontWeight: '600', color: M.ink }, FONT_BODY]}>{a.name}</Text>
            </AreaLink>
          ))}
        </View>
        <View style={{ marginTop: 36 }}>
          <Grid cols={mobile ? 1 : 2} gap={mobile ? 24 : 28} centerLast>
            {market.areas.map((a) => <AreaCard key={a.slug} market={market} area={a} nav={nav} />)}
          </Grid>
        </View>
      </Section>
      <TransitGuide market={market} />
    </View>
  );
}

function AreaDetail({ market, area, nav }: { market: CityMarketConfig; area: CityAreaConfig; nav: CityAreaGuideNav }) {
  const { mobile, wide, width } = useLayout();
  const others = market.areas.filter((a) => a.slug !== area.slug);
  return (
    <View testID={`city-area-page-${area.slug}`}>
      <Section bg={M.bg} pad={56}>
        <AreaLink href={cityAreaPath(null, market.citySlug)} onPress={nav.openHub} label={`All ${market.areaTermPlural.toLowerCase()}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: 12 }}>
          <Feather name="arrow-left" size={16} color={M.primaryText} />
          <Text style={[{ fontSize: 15, fontWeight: '700', color: M.primaryText }, FONT_BODY]}>All {market.areaTermPlural.toLowerCase()}</Text>
        </AreaLink>
        <View style={{ flexDirection: wide ? 'row' : 'column-reverse', gap: wide ? 48 : 24, alignItems: wide ? 'center' : 'stretch' }}>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
            <Eyebrow>{market.cityShortName} {market.areaTerm} guide</Eyebrow>
            <H1 style={{ marginTop: 14 }}>{area.name}</H1>
            <Lead style={{ marginTop: 12 }}>{area.summary}</Lead>
            <View style={{ marginTop: 20 }}>
              <TransitBadges lines={area.transitLines} extras={area.transitExtras} system={market.transitSystemLabel} />
            </View>
            <Btn label={`Browse ${area.name} listings`} size="lg" onPress={() => nav.browse(cityAreaSearchTerm(area))} style={{ marginTop: 28, alignSelf: mobile ? 'stretch' : 'flex-start' }} />
          </View>
          <View style={{ flex: wide ? 1.1 : undefined, minWidth: 0 }}>
            <AreaPhoto photo={area.photo} aspect={wide ? 4 / 3 : 16 / 10} testID="city-area-hero-photo" />
          </View>
        </View>
      </Section>

      <Section bg={M.bg2} pad={56}>
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 24 }}>
          <Card style={{ flex: wide ? 1.3 : undefined, padding: 24 }}>
            <H3>Neighborhoods</H3>
            <Body style={{ marginTop: 6 }}>Tap a neighborhood to see listings there.</Body>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
              {area.neighborhoods.map((n) => <Chip key={n} label={n} onPress={() => nav.browse(n)} testID="city-area-hood" />)}
            </View>
          </Card>
          <Card style={{ flex: wide ? 1 : undefined, padding: 24 }}>
            <H3>Housing styles</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
              {area.housingStyles.map((h) => <Tag key={h} label={h} />)}
            </View>
            <H4 style={{ marginTop: 22 }}>Getting around</H4>
            <Body style={{ marginTop: 6 }}>{area.transitSummary}</Body>
          </Card>
        </View>
      </Section>

      <Section bg={M.bg} pad={56}>
        <H2>Parks, dining & transit</H2>
        <Lead style={{ marginTop: 10, maxWidth: 640 }}>A few places to know around {area.name}.</Lead>
        <AreaMap area={area} />
      </Section>

      {others.length ? (
        <Section bg={M.bg2} pad={56}>
          <H2>Other {market.areaTermPlural.toLowerCase()}</H2>
          <View style={{ marginTop: 24 }}>
            <Grid cols={wide ? Math.min(4, others.length) : width < 360 ? 1 : 2} gap={mobile ? 14 : 20}>
              {others.map((a) => <AreaCard key={a.slug} market={market} area={a} nav={nav} compact />)}
            </Grid>
          </View>
        </Section>
      ) : null}
    </View>
  );
}

/** One template for the city area hub and every area page, on web and native. */
export default function CityAreaGuide({ slug, citySlug, nav }: { slug?: string | null; citySlug?: string; nav: CityAreaGuideNav }) {
  const market = getCityMarket(citySlug);
  const area = getCityArea(slug, market.citySlug);
  return area ? <AreaDetail key={area.slug} market={market} area={area} nav={nav} /> : <Hub market={market} nav={nav} />;
}
