import { readSafeAreaBottom } from './glassTabBarWeb';
import { BlurView } from 'expo-blur';
import { glassBottomDistance } from './glassTabBarLayout';
/**
 * Rhome glass tab bar — labeled glass capsule (Designer spec "FINAL · Labeled glass bar", Dec 30 2026).
 *
 * One presentational component for renter and host. Mobile web uses it from SidebarFrame
 * (components/web/SidebarPanel.tsx). It is written so the native navigators
 * (navigation/RenterTabNavigator.tsx, navigation/HostTabNavigator.tsx) can adopt it later: tabs, selection,
 * badges, presses and test IDs come in as props; routing and visibility rules stay with the caller.
 *
 * Web rendering uses react-native-web primitives plus one injected stylesheet for the parts React Native
 * styles cannot express (backdrop-filter, media queries, :focus-visible, keyframes).
 * Native rendering is not implemented in this branch; on native this component renders nothing.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { rhomeGlassTabIcons, type RhomeIconName } from './RhomeGlassTabIcons';
import {
  GLASS_LABELED,
  glassBadgeLeft,
  glassBadgeShift,
  glassBadgeText,
  glassLabeledTabLayout,
  type GlassTabName,
} from './glassTabBarLayout';

export type RhomeTabBarVariant = 'icons' | 'labels';

export interface RhomeTabBarItem {
  key: string;
  label: string;
  icon: RhomeIconName;
  selected: boolean;
  badge?: number | null;
  onPress: () => void;
  testID?: string;
  badgeTestID?: string;
  /** Web element role; mobile web keeps today's roles (renter links, host tabs). */
  role?: 'link' | 'tab';
}

export interface RhomeTabBarProps {
  items: RhomeTabBarItem[];
  /** Accessible name of the navigation landmark. */
  accessibilityLabel: string;
  variant?: RhomeTabBarVariant;
  /** Dark glass. On web this follows the phone (see useGlassBarDark). */
  dark: boolean;
  testID?: string;
  /** Hide the bar (keyboard open). It is also removed from hit testing and keyboard focus. */
  hidden?: boolean;
  /** Normal-flow placement on web and native (Pi feed). */
  inline?: boolean;
  bottomInset?: number;
}

const STYLE_ID = 'rhome-glass-tabbar-css';

export const GLASS_TABBAR_CSS = `
[data-rgt~="layer"]{position:fixed;left:0;right:0;bottom:0;z-index:320;pointer-events:none;
 --fg:#111111;--tint:rgba(255,255,255,.70);--solid:#FFFFFF;--highlight:rgba(17,17,17,.09);--press:rgba(17,17,17,.14);
 --edge:rgba(17,17,17,.13);--inner-edge:rgba(255,255,255,.72);
 --shadow:0 4px 16px rgba(17,17,17,.12),0 1px 3px rgba(17,17,17,.08);--ring:rgba(255,255,255,.95);}
[data-rgt~="inline"]{position:relative;bottom:auto;}
[data-rgt~="inline"] [data-rgt~="bar"]{margin:0 auto;}
[data-rgt~="layer"][data-rgt~="dark"]{--fg:#FFFFFF;--tint:rgba(17,17,17,.76);--solid:#1C1C1C;--highlight:rgba(255,255,255,.13);--press:rgba(255,255,255,.18);
 --edge:rgba(255,255,255,.22);--inner-edge:rgba(255,255,255,.10);--shadow:0 6px 20px rgba(0,0,0,.32);--ring:rgba(17,17,17,.95);}
[data-rgt~="bar"]{position:relative;margin:0 auto max(12px, env(safe-area-inset-bottom, 0px));height:70px;pointer-events:auto;color:var(--fg);
 border-radius:999px;box-shadow:var(--shadow);}
[data-rgt~="glass"]{position:absolute;inset:0;border-radius:999px;overflow:hidden;pointer-events:none;background:var(--solid);
 box-shadow:inset 0 0 0 .75px var(--edge),inset 0 1px 0 var(--inner-edge);
 transition:background-color 150ms linear;}
@supports ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){
 [data-rgt~="glass"]{background:var(--tint);-webkit-backdrop-filter:blur(20px) saturate(140%);backdrop-filter:blur(20px) saturate(140%);}
}
@media (prefers-reduced-transparency:reduce),(prefers-contrast:more){
 [data-rgt~="glass"]{background:var(--solid);-webkit-backdrop-filter:none;backdrop-filter:none;}
}
[data-rgt~="row"]{position:absolute;inset:0;display:flex;flex-direction:row;align-items:stretch;padding:0 4px;}
[data-rgt~="layer"][data-rgt~="narrow"] [data-rgt~="row"]{padding:0 2px;}
[data-rgt~="slider"]{position:absolute;left:0;top:4px;height:62px;border-radius:999px;background:var(--highlight);pointer-events:none;z-index:0;
 transition:transform 280ms cubic-bezier(.2,.9,.25,1),width 280ms cubic-bezier(.2,.9,.25,1),background-color 150ms linear;}
[data-rgt~="tab"]{position:relative;z-index:2;flex:none;height:100%;min-width:44px;display:flex;flex-direction:column;justify-content:center;align-items:center;
 gap:2px;margin:0;padding:0;border:0;background:transparent;color:var(--fg);cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;
 touch-action:manipulation;border-radius:999px;text-decoration:none;transition:color 150ms linear;}
[data-rgt~="press"]{position:absolute;inset:4px 2px;border-radius:999px;background:transparent;z-index:-1;pointer-events:none;transition:background 80ms linear;}
[data-rgt~="icon"]{position:relative;width:26px;height:26px;flex:none;}
[data-rgt~="glyph"]{position:absolute;inset:0;transition:transform 180ms cubic-bezier(.2,.8,.2,1);}
[data-rgt~="glyph"] svg{position:absolute;inset:0;width:100%;height:100%;transition:opacity 120ms linear;}
[data-rgt~="outline"]{opacity:1;} [data-rgt~="solid"]{opacity:0;}
[data-rgt~="tab"][data-rgt~="selected"] [data-rgt~="outline"]{opacity:0;} [data-rgt~="tab"][data-rgt~="selected"] [data-rgt~="solid"]{opacity:1;}
[data-rgt~="label"]{display:block;font:500 14px/18px Inter,system-ui,sans-serif;white-space:nowrap;letter-spacing:0;text-align:center;color:var(--fg);}
[data-rgt~="tab"][data-rgt~="selected"] [data-rgt~="label"]{font-weight:700;}
[data-rgt~="layer"][data-rgt~="narrow"] [data-rgt~="label"]{letter-spacing:-.2px;}
[data-rgt~="badge"]{position:absolute;z-index:5;top:-7px;min-width:20px;height:20px;padding:0 4px;border-radius:999px;background:#FF5A4A;color:#111111;
 box-shadow:0 0 0 1.5px var(--ring);display:flex;align-items:center;justify-content:center;font:700 14px/16px Inter,system-ui,sans-serif;
 white-space:nowrap;pointer-events:none;font-variant-numeric:tabular-nums;box-sizing:border-box;}
[data-rgt~="tab"]:active [data-rgt~="glyph"],[data-rgt~="tab"][data-rgt~="pressed"] [data-rgt~="glyph"]{transform:scale(.90);transition:transform 80ms ease-in;}
[data-rgt~="tab"]:active [data-rgt~="press"],[data-rgt~="tab"][data-rgt~="pressed"] [data-rgt~="press"]{background:var(--press);}
[data-rgt~="tab"]:focus-visible::after,[data-rgt~="tab"][data-rgt~="focus"]::after{content:"";position:absolute;inset:3px 1px;border:2px solid var(--fg);border-radius:999px;pointer-events:none;}
[data-rgt~="glyph"][data-rgt~="pop"]{animation:rgt-pop 300ms cubic-bezier(.2,.8,.2,1);}
@keyframes rgt-pop{0%{transform:scale(.90);}45%{transform:scale(1.10);}75%{transform:scale(.98);}100%{transform:scale(1);}}
[data-rgt~="tooltip"]{position:absolute;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);background:#111111;color:#FFFFFF;border-radius:8px;
 padding:5px 9px;font:600 14px/18px Inter,system-ui,sans-serif;white-space:nowrap;pointer-events:none;z-index:30;opacity:0;visibility:hidden;
 box-shadow:0 4px 12px rgba(0,0,0,.16);}
[data-rgt~="layer"][data-rgt~="dark"] [data-rgt~="tooltip"]{background:#FFFFFF;color:#111111;}
[data-rgt~="tab"][data-rgt~="first"] [data-rgt~="tooltip"]{left:4px;transform:none;}
[data-rgt~="tab"][data-rgt~="last"] [data-rgt~="tooltip"]{left:auto;right:4px;transform:none;}
[data-rgt~="tab"]:focus-visible [data-rgt~="tooltip"]{opacity:1;visibility:visible;}
@media (hover:hover){[data-rgt~="tab"]:hover [data-rgt~="tooltip"]{opacity:1;visibility:visible;transition:opacity 100ms 250ms;}}
[data-rgt~="tab"][data-rgt~="suppress-tooltip"] [data-rgt~="tooltip"]{opacity:0!important;visibility:hidden!important;}
@media (forced-colors:active){
 [data-rgt~="glass"]{background:Canvas;border:1px solid CanvasText;}
 [data-rgt~="tab"]{color:CanvasText;}
 [data-rgt~="slider"]{border:2px solid Highlight;}
 [data-rgt~="badge"]{forced-color-adjust:none;}
}
[data-rgt~="layer"][data-rgt~="nomotion"],[data-rgt~="layer"][data-rgt~="nomotion"] *{transition:none!important;animation:none!important;}
@media (prefers-reduced-motion:reduce){
 [data-rgt~="layer"],[data-rgt~="layer"] *,[data-rgt~="layer"] [data-rgt~="glyph"]{transition:none!important;animation:none!important;}
 [data-rgt~="tab"]:active [data-rgt~="glyph"],[data-rgt~="tab"][data-rgt~="pressed"] [data-rgt~="glyph"]{transform:none;}
}
[data-rgt~="layer"][data-rgt~="hidden"]{visibility:hidden;pointer-events:none;}
[data-rgt~="layer"][data-rgt~="hidden"] [data-rgt~="bar"]{pointer-events:none;}
`;

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = GLASS_TABBAR_CSS;
  document.head.appendChild(el);
}

function Glyph({ name, solid, color }: { name: RhomeIconName; solid: boolean; color: string }) {
  const paths = rhomeGlassTabIcons[name][solid ? 'solid' : 'outline'];
  return (
    <Svg width={GLASS_LABELED.icon} height={GLASS_LABELED.icon} viewBox="0 0 24 24" fill="none" aria-hidden>
      {paths.map((p, i) =>
        p.mode === 'stroke' ? (
          <Path key={i} d={p.d} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ) : (
          <Path key={i} d={p.d} fill={color} fillRule={p.fillRule ?? 'nonzero'} />
        ),
      )}
    </Svg>
  );
}

const web = Platform.OS === 'web';
const ds = (...names: Array<string | false | null | undefined>) =>
  web ? ({ dataSet: { rgt: names.filter(Boolean).join(' ') } } as any) : {};

export function RhomeTabBar({ items, accessibilityLabel, dark, testID, hidden = false, inline = false, bottomInset = 0 }: RhomeTabBarProps) {
  const { width: winW } = useWindowDimensions();
  const [layerW, setLayerW] = useState(winW);
  const mounted = useRef(false);
  const [popKey, setPopKey] = useState<string | null>(null);
  const prevSelected = useRef<string | null>(items.find((i) => i.selected)?.key ?? null);
  const [suppressTip, setSuppressTip] = useState(false);

  useLayoutEffect(() => {
    if (web) ensureStyles();
  }, []);

  const names = items.map((i) => i.label as GlassTabName);
  const layout = useMemo(() => glassLabeledTabLayout(layerW || winW, names), [layerW, winW, names.join('|')]);
  const narrow = (layerW || winW) < 360;
  const selectedIndex = items.findIndex((i) => i.selected);
  const selectedKey = selectedIndex >= 0 ? items[selectedIndex].key : null;

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      prevSelected.current = selectedKey;
      return;
    }
    if (selectedKey && selectedKey !== prevSelected.current) {
      setPopKey(selectedKey);
      const t = setTimeout(() => setPopKey(null), 320);
      prevSelected.current = selectedKey;
      return () => clearTimeout(t);
    }
    prevSelected.current = selectedKey;
  }, [selectedKey]);

  useEffect(() => {
    if (!web || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSuppressTip(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!web && !inline) return null;

  const sliderW = selectedIndex >= 0 ? layout.widths[selectedIndex] - 4 : 0;
  const sliderX = selectedIndex >= 0 ? layout.xs[selectedIndex] + (layout.widths[selectedIndex] - sliderW) / 2 : 0;
  const fg = dark ? '#FFFFFF' : '#111111';

  return (
    <View
      {...ds('layer', inline && 'inline', dark && 'dark', narrow && 'narrow', hidden && 'hidden')}
      style={inline
        ? { position: 'relative' as any, zIndex: 320, flexShrink: 0, paddingTop: 10, paddingBottom: glassBottomDistance(web ? readSafeAreaBottom() : bottomInset), pointerEvents: 'none' }
        : { position: 'fixed' as any, left: 0, right: 0, bottom: 0, zIndex: 320, pointerEvents: 'none' }}
      accessibilityRole={'navigation' as any}
      accessibilityLabel={accessibilityLabel}
      {...(web ? ({ role: 'navigation', 'aria-label': accessibilityLabel, 'aria-hidden': hidden ? true : undefined } as any) : {})}
      testID={testID}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w && Math.abs(w - layerW) > 0.5) setLayerW(w);
      }}
    >
      <View {...ds('bar')} style={{ width: layout.barWidth, height: GLASS_LABELED.height, ...(!web ? { borderRadius: 35, backgroundColor: dark ? 'rgba(28,28,28,0.76)' : 'rgba(255,255,255,0.70)', shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 8, elevation: 4 } : {}), alignSelf: 'center', pointerEvents: hidden ? 'none' : 'auto' }} {...(web ? ({ 'data-rhome-glass-bar': '1' } as any) : {})}>
        <View {...ds('glass')} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 999, ...(!web ? { overflow: 'hidden' as const, borderWidth: 0.75, borderColor: dark ? 'rgba(255,255,255,0.13)' : 'rgba(17,17,17,0.13)' } : {}) }}>
          {!web && Platform.OS === 'ios' ? <BlurView intensity={60} tint={dark ? 'dark' : 'light'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
        </View>
        <View {...ds('row')} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', ...(!web ? { paddingHorizontal: layout.pad } : {}) }}>
          {selectedIndex >= 0 ? (
            <View
              {...ds('slider')}
              pointerEvents="none"
              style={{ position: 'absolute', left: 0, top: 4, height: 62, width: sliderW, borderRadius: 999, ...(!web ? { backgroundColor: dark ? 'rgba(255,255,255,0.13)' : 'rgba(17,17,17,0.09)' } : {}), transform: [{ translateX: sliderX }] }}
            />
          ) : null}
          {items.map((item, i) => {
            const badge = glassBadgeText(item.badge);
            const shift = glassBadgeShift(badge);
            const label = badge ? item.label + ', ' + (Number(item.badge) || 0) + ' unread' : item.label;
            const role = item.role ?? 'link';
            return (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                testID={item.testID}
                accessibilityRole={role}
                accessibilityLabel={label}
                accessibilityState={{ selected: item.selected }}
                {...ds('tab', item.selected && 'selected', i === 0 && 'first', i === items.length - 1 && 'last', suppressTip && 'suppress-tooltip')}
                {...(web
                  ? ({
                      'aria-current': item.selected ? 'page' : undefined,
                      tabIndex: hidden ? -1 : 0,
                      onPointerDown: () => setSuppressTip(true),
                      onFocus: () => setSuppressTip(false),
                    } as any)
                  : {})}
                style={{ width: layout.widths[i], height: '100%' as any, alignItems: 'center', justifyContent: 'center', ...(!web ? { gap: 2 } : {}) }}
              >
                <View {...ds('press')} pointerEvents="none" />
                <View {...ds('icon')} style={{ width: 26, height: 26 }}>
                  <View
                    {...ds('glyph', popKey === item.key && 'pop')}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transform: shift ? [{ translateX: shift }] : undefined }}
                  >
                    <View {...ds('outline')} style={{ position: 'absolute', top: 0, left: 0, width: 26, height: 26, ...(!web ? { opacity: item.selected ? 0 : 1 } : {}) }}>
                      <Glyph name={item.icon} solid={false} color={fg} />
                    </View>
                    <View {...ds('solid')} style={{ position: 'absolute', top: 0, left: 0, width: 26, height: 26, ...(!web ? { opacity: item.selected ? 1 : 0 } : {}) }}>
                      <Glyph name={item.icon} solid color={fg} />
                    </View>
                  </View>
                  {badge ? (
                    <View
                      {...ds('badge')}
                      testID={item.badgeTestID}
                      pointerEvents="none"
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      {...(web ? ({ 'aria-hidden': true, 'data-rgt-badge': badge } as any) : {})}
                      style={{ position: 'absolute', top: -7, left: glassBadgeLeft(badge), ...(!web ? { zIndex: 5, minWidth: 20, height: 20, paddingHorizontal: 4, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center' as const, justifyContent: 'center' as const } : {}) }}
                    >
                      <Text style={{ color: '#111111', fontSize: 14, lineHeight: 16, fontWeight: '700', fontFamily: 'Inter, system-ui, sans-serif' }}>{badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  {...ds('label')}
                  numberOfLines={1}
                  style={{ fontSize: 14, lineHeight: 18, fontWeight: item.selected ? '700' : '500', color: fg, fontFamily: web ? 'Inter, system-ui, sans-serif' : 'Inter-Regular', ...(!web && narrow ? { letterSpacing: -0.2 } : {}) }}
                >
                  {item.label}
                </Text>
                {web ? <View {...ds('tooltip')} pointerEvents="none" {...(web ? ({ 'aria-hidden': true } as any) : {})}>
                  <Text style={{ color: dark ? '#111111' : '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: '600' }}>{item.label}</Text>
                </View> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default RhomeTabBar;
