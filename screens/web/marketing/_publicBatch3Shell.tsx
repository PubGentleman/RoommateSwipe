import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { WebBrandLogo } from '../../../components/WebBrandLogo';
import { MenuIcon, XIcon } from '../../../components/ui/LucideIcons';
import { PUBLIC_PATHS } from '../../../utils/webSeo';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveAppRole, ROLE_HOME_WEB } from '../../../utils/roleAccess';
import { FONT_BODY } from './_shell';
import { B3, POSTAL_LINE } from './_batch3';

/**
 * Redesign Batch 3 public header + footer (BATCH-3-SPEC.md "Shared Public Header & Footer").
 * Used only by the Batch 3 pages so the other marketing pages keep their current chrome.
 * The footer keeps the existing Fair Housing / non-broker notice and adds the postal address.
 */

type Go = (key: string, params?: Record<string, unknown>) => void;

const NAV = [
  { key: 'WebDiscover', label: 'Browse NYC' },
  { key: 'WebCityAreas', label: 'Boroughs' },
  { key: 'WebPricing', label: 'Pricing' },
  { key: 'WebAbout', label: 'About' },
  { key: 'WebDownload', label: 'Get the app' },
];

function hrefFor(key: string): string | undefined {
  return (PUBLIC_PATHS as any)[key];
}

function LinkText({ label, routeKey, onGo, style, textStyle, current, testID }: { label: string; routeKey: string; onGo: Go; style?: any; textStyle?: any; current?: boolean; testID?: string }) {
  const href = hrefFor(routeKey);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      {...(href && Platform.OS === 'web' ? ({ href } as any) : {})}
      {...(current ? ({ 'aria-current': 'page' } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onGo(routeKey); }}
      style={[{ minHeight: 44, minWidth: 44, justifyContent: 'center' }, style]}
    >
      <Text style={textStyle}>{label}</Text>
    </Pressable>
  );
}

export function PublicBatch3Shell({ children, active }: { children: React.ReactNode; active?: string }) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const mobile = width < 900;
  const narrow = width <= 340;
  const [menuOpen, setMenuOpen] = useState(false);
  const appHome = user ? (ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore') : null;
  const go: Go = (key, params) => {
    setMenuOpen(false);
    try { navigation.navigate(key, params); } catch { /* no-op */ }
  };
  const smallBtn = { height: 40, paddingHorizontal: narrow ? 12 : 16, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: B3.canvas }} contentContainerStyle={{ flexGrow: 1 }}>
      <View role="navigation" aria-label="Main" style={{ backgroundColor: B3.surface, borderBottomWidth: 1, borderBottomColor: B3.line, ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 0, zIndex: 100 } as any) : {}) }}>
        <View style={{ height: mobile ? 60 : 68, paddingHorizontal: mobile ? 16 : 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <View style={{ minHeight: 44, justifyContent: 'center' }}><WebBrandLogo height={mobile ? 26 : 28} /></View>
          {!mobile ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}>
              {NAV.map((it) => (
                <LinkText
                  key={it.key}
                  label={it.label}
                  routeKey={it.key}
                  onGo={go}
                  current={active === it.key}
                  textStyle={[{ fontSize: 15, fontWeight: active === it.key ? '700' : '600', color: active === it.key ? B3.ink : B3.ink2 }, FONT_BODY]}
                />
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: mobile ? 8 : 10 }}>
            {appHome ? (
              <Pressable accessibilityRole="button" onPress={() => go(appHome)} style={[smallBtn, { backgroundColor: B3.coral }]}>
                <Text style={[{ fontSize: 14, fontWeight: '700', color: B3.ink }, FONT_BODY]}>Open App</Text>
              </Pressable>
            ) : (
              <>
                <LinkText
                  label="Log in"
                  routeKey="Login"
                  onGo={go}
                  style={[smallBtn, { borderWidth: 1.5, borderColor: B3.ink, backgroundColor: B3.surface, minWidth: 0 }]}
                  textStyle={[{ fontSize: 14, fontWeight: '600', color: B3.ink }, FONT_BODY]}
                />
                <LinkText
                  label={mobile ? 'Sign up' : 'Create account'}
                  routeKey="WebSignUp"
                  onGo={go}
                  style={[smallBtn, { backgroundColor: B3.coral, minWidth: 0 }]}
                  textStyle={[{ fontSize: 14, fontWeight: '700', color: B3.ink }, FONT_BODY]}
                />
              </>
            )}
            {mobile ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={menuOpen ? 'Close menu' : 'Open menu'}
                testID="batch3-menu-toggle"
                onPress={() => setMenuOpen((o) => !o)}
                style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}
              >
                {menuOpen ? <XIcon size={20} color={B3.ink} /> : <MenuIcon size={20} color={B3.ink} />}
              </Pressable>
            ) : null}
          </View>
        </View>
        {mobile && menuOpen ? (
          <View style={{ borderTopWidth: 1, borderTopColor: B3.line, paddingHorizontal: 16, paddingVertical: 8 }}>
            {NAV.map((it) => (
              <LinkText
                key={it.key}
                label={it.label}
                routeKey={it.key}
                onGo={go}
                current={active === it.key}
                style={{ minHeight: 48 }}
                textStyle={[{ fontSize: 15, fontWeight: active === it.key ? '700' : '600', color: active === it.key ? B3.ink : B3.ink2 }, FONT_BODY]}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View role="main" style={{ flexGrow: 1, flexShrink: 0 }}>{children}</View>

      <View role="contentinfo" style={{ flexShrink: 0, backgroundColor: B3.surface, borderTopWidth: 1, borderTopColor: B3.line }}>
        <View style={{ paddingVertical: mobile ? 22 : 28, paddingHorizontal: mobile ? 16 : 36, gap: 14 }}>
          <View testID="marketing-footer-fair-housing">
            <Text style={[{ fontSize: 14, lineHeight: 20, color: B3.ink }, FONT_BODY]}>
              <Text
                accessibilityRole="link"
                {...(Platform.OS === 'web' ? ({ href: '/fair-housing' } as any) : {})}
                onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } go('WebFairHousing'); }}
                style={[{ fontWeight: '700', color: B3.ink, textDecorationLine: 'underline' }, FONT_BODY]}
              >Fair Housing notice · </Text>
              Rhome and its users follow federal, New York State, and NYC fair housing laws. Rhome is a technology platform, not a real estate broker.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <Text style={[{ fontSize: 14, lineHeight: 20, color: B3.ink2, flexShrink: 1 }, FONT_BODY]}>
              <Text style={[{ fontWeight: '700', color: B3.ink }, FONT_BODY]}>Rhome</Text> · NYC only · 18+ · Tech platform, not a broker · Free to start for hosts and renters.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, maxWidth: '100%', flexShrink: 1, minWidth: 0, ...(mobile ? { width: '100%' as const } : {}) }}>
              {[
                { label: 'About', key: 'WebAbout' },
                { label: 'Boroughs', key: 'WebCityAreas' },
                { label: 'Pricing', key: 'WebPricing' },
                { label: 'Terms', key: 'WebTermsOfService' },
                { label: 'Privacy', key: 'WebPrivacyPolicy' },
                { label: 'Fair Housing', key: 'WebFairHousing' },
              ].map((l) => (
                <LinkText key={l.key} label={l.label} routeKey={l.key} onGo={go} textStyle={[{ color: B3.link, fontWeight: '600', fontSize: 15 }, FONT_BODY]} />
              ))}
            </View>
          </View>
          <Text testID="batch3-footer-postal" style={[{ fontSize: 14, lineHeight: 20, color: B3.ink2 }, FONT_BODY]}>{POSTAL_LINE}</Text>
        </View>
      </View>
    </ScrollView>
  );
}
