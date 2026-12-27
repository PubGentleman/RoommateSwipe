import React from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Rect, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../VectorIcons';
import {
  HOST_LISTING_ROLES,
  HOST_ROLE_COMING_SOON_LABEL,
  type HostListingRole,
} from '../../utils/signupHostRoles';

/**
 * "Which describes you best?" host role selection — Designer Option 2, "Split NYC onboarding"
 * (Errol picked Option 2 on Dec 27 2026). Shared by the native/web gate picker
 * (screens/host/onboarding/HostTypeSelectScreen.tsx) and web host onboarding step 1
 * (screens/web/WebHostOnboardingScreen.tsx) so mobile web, desktop web, iOS and Android match.
 *
 * Desktop web (>= 960px): 42% sunlit NYC photo panel + 58% light panel with the 4 stacked role cards.
 * Everything narrower (mobile web, tablet web, native iOS, native Android): top bar + stacked cards + docked Continue.
 * Visual only: selection, saving, legal hold and navigation stay in the calling screens.
 */

const PHOTO = require('../../assets/photos/williamsburg-living.jpg');
// Designer's logo from the Option 2 renders (black icon tile, coral pin, black "r", coral "home").
const LOGO = require('../../assets/web/rhome-logo-host-setup.png');
const LOGO_ASPECT = 960 / 300;

export const HOST_ROLE_SPLIT_BREAKPOINT = 960;

const INK = '#111111';
const CANVAS = '#F2F3F5';
const CORAL = '#FF5A4A';
const DEEP_CORAL = '#C62F28';

const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const BODY = Platform.OS === 'web' ? ({ fontFamily: "Inter, 'Plus Jakarta Sans', system-ui, sans-serif" } as any) : {};
const WEB = Platform.OS === 'web';

type Visual = { icon: string; color: string; tile: string };
const ROLE_VISUALS: Record<HostListingRole, Visual> = {
  live_in_host: { icon: 'home', color: '#C62F28', tile: '#FFF0EE' },
  landlord: { icon: 'key', color: '#111111', tile: '#F2F3F5' },
  agent: { icon: 'award', color: '#9A5B00', tile: '#FFF4DC' },
  company: { icon: 'building', color: '#166534', tile: '#ECFDF3' },
};

function BuildingIcon({ size, color }: { size: number; color: string }) {
  const p = { stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={4} y={3} width={16} height={18} rx={1.5} {...p} />
      <Path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2" {...p} />
      <Path d="M10.5 21v-3h3v3" {...p} />
    </Svg>
  );
}

function Logo({ height }: { height: number }) {
  return (
    <Image
      source={LOGO}
      alt="Rhome"
      accessibilityLabel="Rhome"
      contentFit="contain"
      style={{ width: Math.round(height * LOGO_ASPECT), height }}
    />
  );
}

function Dots({ inactive = '#E5E7EB' }: { inactive?: string }) {
  return (
    <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2].map((i) => (
        <View key={i} style={[s.dot, { backgroundColor: i === 0 ? CORAL : inactive }]} />
      ))}
    </View>
  );
}

export interface HostRolePickerProps {
  selected: HostListingRole | null;
  onSelect: (role: HostListingRole) => void;
  onContinue: () => void;
  onBack?: () => void;
  saving?: boolean;
  /** Extra content kept from the existing screen (e.g. host-only notice, benefits, license field, errors). */
  children?: React.ReactNode;
  continueTestID?: string;
}

export function HostRolePicker({ selected, onSelect, onContinue, onBack, saving = false, children, continueTestID }: HostRolePickerProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const split = WEB && width >= HOST_ROLE_SPLIT_BREAKPOINT;
  const tablet = WEB && !split && width >= 700;
  const canContinue = !!selected && !saving && !HOST_LISTING_ROLES.find((r) => r.key === selected)?.comingSoon;

  const cards = (
    <View style={[s.list, { gap: split ? 14 : 10 }]} accessibilityRole={'radiogroup' as any} accessibilityLabel="Which describes you best?">
      {HOST_LISTING_ROLES.map((role) => {
        const v = ROLE_VISUALS[role.key];
        const soon = role.comingSoon;
        const isSelected = !soon && selected === role.key;
        const iconSize = split ? 28 : 24;
        const tile = split ? 56 : 48;
        return (
          <Pressable
            key={role.key}
            disabled={soon}
            onPress={() => { if (!soon) onSelect(role.key); }}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, selected: isSelected, disabled: soon }}
            accessibilityLabel={soon ? `${role.title}, ${HOST_ROLE_COMING_SOON_LABEL}` : `${role.title}. ${role.description}`}
            aria-disabled={soon ? true : undefined}
            testID={`host-role-card-${role.key}`}
            style={({ pressed, hovered }: any) => [
              s.card,
              { padding: split ? 20 : 16, gap: split ? 18 : 14 },
              isSelected && s.cardSelected,
              soon && s.cardSoon,
              !soon && !isSelected && hovered ? s.cardHover : null,
              pressed && !soon ? { opacity: 0.92 } : null,
              WEB ? ({ cursor: soon ? 'not-allowed' : 'pointer' } as any) : null,
            ]}
          >
            <View style={[s.tile, { width: tile, height: tile, backgroundColor: isSelected && role.key === 'live_in_host' ? '#FFFFFF' : v.tile }, soon && s.fade]}>
              {v.icon === 'building' ? <BuildingIcon size={iconSize} color={v.color} /> : <Feather name={v.icon} size={iconSize} color={v.color} />}
            </View>

            <View style={s.txt}>
              {!split && soon ? (
                <View style={s.titleRow}>
                  <Text style={[s.title, s.fade, { fontSize: 17, flexShrink: 1 }]}>{role.title}</Text>
                  <ComingSoonPill role={role.key} compact />
                </View>
              ) : (
                <Text style={[s.title, soon && s.fade, { fontSize: split ? 19 : 17 }]}>{role.title}</Text>
              )}
              <Text style={[s.desc, soon && s.fade]}>{role.description}</Text>
            </View>

            {soon ? (
              !split ? null : <ComingSoonPill role={role.key} />
            ) : (
              <View style={[s.radio, isSelected && s.radioSelected]}>
                {isSelected ? <Feather name="check" size={15} color={INK} /> : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  const continueButton = (full: boolean) => (
    <Pressable
      onPress={onContinue}
      disabled={!canContinue}
      accessibilityRole="button"
      accessibilityState={{ disabled: !canContinue }}
      accessibilityLabel="Continue"
      testID={continueTestID ?? 'host-role-continue'}
      style={({ hovered }: any) => [
        s.cta,
        full ? { alignSelf: 'stretch' } : { minWidth: 220, paddingHorizontal: 28 },
        canContinue ? s.ctaOn : s.ctaOff,
        canContinue && hovered ? { backgroundColor: '#FF6B5C' } : null,
        WEB ? ({ cursor: canContinue ? 'pointer' : 'not-allowed' } as any) : null,
      ]}
    >
      {saving ? (
        <ActivityIndicator color={canContinue ? INK : '#4B5563'} />
      ) : (
        <>
          <Text style={[s.ctaText, { color: canContinue ? INK : '#4B5563' }]}>Continue</Text>
          {canContinue ? <Feather name="arrow-right" size={18} color={INK} /> : null}
        </>
      )}
    </Pressable>
  );

  if (split) {
    return (
      <View style={s.splitRoot} testID="host-role-split">
        <View style={s.hero}>
          <Image source={PHOTO} alt="Sunlit NYC apartment living room" contentFit="cover" style={StyleSheet.absoluteFill as any} />
          <LinearGradient
            colors={['rgba(17,17,17,0.66)', 'rgba(17,17,17,0.10)', 'rgba(17,17,17,0.30)', 'rgba(17,17,17,0.90)', 'rgba(17,17,17,0.95)']}
            locations={[0, 0.28, 0.5, 0.76, 1]}
            style={StyleSheet.absoluteFill as any}
          />
          <View style={s.heroBrand}>
            <Logo height={40} />
            <View style={s.heroTag}><Text style={s.heroTagText}>Host setup</Text></View>
          </View>
          <View style={s.heroCopy}>
            <Text style={s.heroTitle} accessibilityRole="header">
              {'Welcome, host.\nLet\'s set up '}<Text style={{ color: CORAL }}>your space.</Text>
            </Text>
            <Text style={s.heroSub}>Tell us who you are and we'll tailor the listing tools, questions, and dashboard to fit.</Text>
          </View>
        </View>

        <View style={s.panel}>
          <View style={s.panelTop}>
            <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.backPill} testID="host-role-back">
              <Feather name="chevron-left" size={22} color={INK} />
              <Text style={s.backText}>Back</Text>
            </Pressable>
            <View style={s.stepWrap}>
              <Text style={s.stepText}>Step 1 of 3</Text>
              <Dots inactive="#D9DCE1" />
            </View>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={s.panelScroll} showsVerticalScrollIndicator={false}>
            <View style={s.inner}>
              <View style={{ marginBottom: 28 }}>
                <Text style={[s.h1, { fontSize: 40 }]} accessibilityRole="header">Which describes you best?</Text>
                <Text style={[s.sub, { fontSize: 17, marginTop: 10 }]}>This shapes your host experience and can't be changed later.</Text>
              </View>
              {cards}
              <View style={s.foot}>
                <Text style={s.hint}>Pick the option that matches how you'll list.</Text>
                {continueButton(false)}
              </View>
              {/* Existing extra content (benefits, notices) stays reachable below the Continue row, so Continue stays in view. */}
              {children ? <View style={{ marginTop: 20, gap: 12 }}>{children}</View> : null}
            </View>
          </ScrollView>
        </View>
      </View>
    );
  }

  return (
    <View style={s.mobileRoot} testID="host-role-mobile">
      <View style={[s.topBar, { paddingTop: insets.top, height: 60 + insets.top }]}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.backIcon} testID="host-role-back">
          <Feather name="chevron-left" size={24} color={INK} />
        </Pressable>
        <Logo height={30} />
        <View style={[s.stepWrap, { marginLeft: 'auto' }]}>
          <Text style={s.stepText}>Host setup</Text>
          <Dots />
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.mobileScroll, tablet && { alignItems: 'center' }]} showsVerticalScrollIndicator={false}>
        <View style={[s.mobileCol, tablet && { maxWidth: 560 }]}>
          <Text style={[s.h1, { fontSize: tablet ? 36 : 30 }]} accessibilityRole="header">Which describes you best?</Text>
          <Text style={[s.sub, { fontSize: 16, marginTop: 10, marginBottom: 20 }]}>This shapes your host experience and can't be changed later.</Text>
          {cards}
          {children ? <View style={{ marginTop: 16, gap: 12 }}>{children}</View> : null}
        </View>
      </ScrollView>

      <View style={[s.dock, { paddingBottom: Math.max(insets.bottom, 14) + 20 }]}>
        <View style={[tablet && { maxWidth: 560, width: '100%', alignSelf: 'center' }]}>{continueButton(true)}</View>
      </View>
    </View>
  );
}

function ComingSoonPill({ role, compact }: { role: HostListingRole; compact?: boolean }) {
  return (
    <View style={[s.soonPill, compact && { height: 28, paddingHorizontal: 10 }]} testID={`host-role-coming-soon-${role}`}>
      <Text style={s.soonText}>{HOST_ROLE_COMING_SOON_LABEL}</Text>
    </View>
  );
}

const shadowCard = WEB
  ? ({ boxShadow: '0 1px 2px rgba(17,17,17,.04), 0 8px 24px -12px rgba(17,17,17,.12)' } as any)
  : { shadowColor: INK, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 };
const shadowSelected = WEB
  ? ({ boxShadow: '0 0 0 1.5px #C62F28, 0 0 0 5px rgba(255,90,74,.14), 0 10px 28px -12px rgba(255,90,74,.35)' } as any)
  : { shadowColor: CORAL, shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 };
const shadowCta = WEB ? ({ boxShadow: '0 8px 20px -10px rgba(255,90,74,.7)' } as any) : {};

const s = StyleSheet.create({
  splitRoot: { flex: 1, flexDirection: 'row', backgroundColor: CANVAS, ...(WEB ? ({ height: '100vh', minHeight: '100vh' } as any) : {}) },
  hero: { width: '42%', position: 'relative', overflow: 'hidden', backgroundColor: '#2A2622' },
  heroBrand: { position: 'absolute', top: 36, left: 44, flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroTag: { backgroundColor: 'rgba(17,17,17,0.55)', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999 },
  heroTagText: { ...BODY, fontSize: 14, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', color: '#FFFFFF' },
  heroCopy: { position: 'absolute', left: 44, right: 44, bottom: 52 },
  heroTitle: { ...DISPLAY, fontSize: 46, lineHeight: 49, fontWeight: '800', letterSpacing: -1.3, color: '#FFFFFF' },
  heroSub: { ...BODY, fontSize: 18, lineHeight: 26, marginTop: 16, color: '#FFFFFF', maxWidth: 470 },
  panel: { flex: 1, backgroundColor: CANVAS },
  panelTop: { height: 72, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 56 },
  backPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingLeft: 10, paddingRight: 14, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', ...(WEB ? ({ cursor: 'pointer' } as any) : {}) },
  backText: { ...BODY, fontSize: 15, fontWeight: '600', color: INK },
  stepWrap: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepText: { ...BODY, fontSize: 15, fontWeight: '600', color: '#374151' },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 22, height: 6, borderRadius: 3 },
  panelScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 24, paddingHorizontal: 32 },
  inner: { width: '100%', maxWidth: 620 },
  h1: { ...DISPLAY, fontWeight: '800', letterSpacing: -1, color: INK, lineHeight: undefined },
  sub: { ...BODY, color: '#374151', lineHeight: 24 },
  list: { flexDirection: 'column' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(17,17,17,0.08)',
    ...shadowCard,
  },
  cardHover: { borderColor: 'rgba(17,17,17,0.22)' },
  cardSelected: { borderColor: CORAL, backgroundColor: '#FFF5F4', ...shadowSelected },
  cardSoon: { ...(WEB ? ({ boxShadow: 'none' } as any) : { elevation: 0, shadowOpacity: 0 }) },
  fade: { opacity: 0.78 },
  tile: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  txt: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { ...DISPLAY, fontWeight: '700', color: INK, letterSpacing: -0.2 },
  desc: { ...BODY, fontSize: 15, lineHeight: 21, color: '#374151', marginTop: 3 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#6B7280', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  radioSelected: { borderColor: DEEP_CORAL, backgroundColor: CORAL },
  soonPill: { height: 30, paddingHorizontal: 12, borderRadius: 999, backgroundColor: CANVAS, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  soonText: { ...BODY, fontSize: 14, fontWeight: '600', color: '#4B5563' },
  foot: { marginTop: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20 },
  hint: { ...BODY, fontSize: 14, fontWeight: '500', color: '#4B5563', flexShrink: 1 },
  cta: { height: 56, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ctaOn: { backgroundColor: CORAL, ...shadowCta },
  ctaOff: { backgroundColor: '#E5E7EB' },
  ctaText: { ...DISPLAY, fontSize: 17, fontWeight: '700' },
  mobileRoot: { flex: 1, backgroundColor: CANVAS },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
  backIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', ...(WEB ? ({ cursor: 'pointer' } as any) : {}) },
  mobileScroll: { paddingTop: 24, paddingHorizontal: 20, paddingBottom: 32 },
  mobileCol: { width: '100%' },
  dock: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 14, paddingHorizontal: 20 },
});

export default HostRolePicker;
