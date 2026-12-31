import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View, AccessibilityInfo, Easing, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { BODY_700, DISPLAY, T } from './BoostKit';
import { a11yState } from '../../utils/a11y';

export const SECONDARY = '#55595E';

const ICONS = {
  text: 'M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9.6 9.6 0 0 1-4-.9L3 21l1.9-5.4A8.5 8.5 0 1 1 21 11.5Z',
  mail: '',
  share: 'M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  copy: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
  link: 'M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-2 2M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l2-2',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6 6 18',
  next: 'm9 5 7 7-7 7',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
} as const;
export type InviteIconName = keyof typeof ICONS;

export function InviteIcon({ name, size = 20, color = T.ink as string }: { name: InviteIconName; size?: number; color?: string }) {
  const p = { fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexShrink: 0 }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        {name === 'mail' ? <><Rect x={3} y={5} width={18} height={14} rx={2} {...p} /><Path d="m3 7 9 6 9-6" {...p} /></> : null}
        {name === 'copy' ? <Rect x={8} y={8} width={12} height={12} rx={2} {...p} /> : null}
        {ICONS[name] ? <Path d={ICONS[name]} {...p} /> : null}
      </Svg>
    </View>
  );
}

export function useInviteReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const m = window.matchMedia('(prefers-reduced-motion: reduce)');
      const change = () => setReduced(m.matches);
      change();
      m.addEventListener?.('change', change);
      return () => m.removeEventListener?.('change', change);
    }
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setReduced(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduced;
}

const CSS = [
  '[data-invite-control]:focus-visible{outline:3px solid #111111!important;outline-offset:2px!important;box-shadow:0 0 0 2px #fff!important}',
  '[data-invite-dialog-title]:focus{outline:none}',
  '[data-invite-control]{transition:transform 80ms ease,background-color 120ms ease}',
  '@media (hover:hover){',
  '[data-invite-control="primary"]:not([aria-disabled="true"]):hover{box-shadow:inset 0 0 0 100px rgba(17,17,17,.08)}',
  '[data-invite-control="secondary"]:not([aria-disabled="true"]):hover,[data-invite-control="plain"]:not([aria-disabled="true"]):hover{box-shadow:inset 0 0 0 100px rgba(17,17,17,.05)}',
  '[data-invite-control]:focus-visible:hover{box-shadow:0 0 0 2px #fff!important}',
  '}',
  '[data-invite-wrap]{overflow-wrap:anywhere;word-break:normal}',
  '[data-invite-link-part]{display:block;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis}',
  '[data-invite-pretty]{text-wrap:pretty}',
  '@media (prefers-reduced-motion:reduce){[data-invite-control]{transition:none!important;transform:none!important}}',
].join('\n');

export function InviteWebStyles() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const existing = document.getElementById('rhome-invite-styles');
    if (existing) {
      existing.setAttribute('data-count', String(Number(existing.getAttribute('data-count') || '1') + 1));
    } else {
      const el = document.createElement('style');
      el.id = 'rhome-invite-styles';
      el.textContent = CSS;
      el.setAttribute('data-count', '1');
      document.head.appendChild(el);
    }
    return () => {
      const el = document.getElementById('rhome-invite-styles');
      if (!el) return;
      const n = Number(el.getAttribute('data-count') || '1') - 1;
      if (n <= 0) el.remove(); else el.setAttribute('data-count', String(n));
    };
  }, []);
  return null;
}

export function heading(level: 1 | 2 | 3): any {
  return Platform.OS === 'web' ? { role: 'heading', 'aria-level': level } : { accessibilityRole: 'header' };
}

export function webData(data: Record<string, string>): any {
  return Platform.OS === 'web' ? { dataSet: data } : {};
}

export function useInviteTextScale() {
  const { fontScale } = useWindowDimensions();
  return fontScale || 1;
}

type ButtonProps = {
  label: string;
  icon?: InviteIconName;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'copy' | 'retry' | 'plain';
  disabled?: boolean;
  copied?: boolean;
  reduced?: boolean;
  narrow?: boolean;
  dialog?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  innerRef?: React.Ref<any>;
};

export function InviteButton({
  label, icon, onPress, kind = 'secondary', disabled = false, copied = false, reduced = false,
  narrow = false, dialog = false, testID, accessibilityLabel: a11yLabel, hint, style, innerRef,
}: ButtonProps) {
  const fade = useRef(new Animated.Value(1)).current;
  const previous = useRef(copied);
  useEffect(() => {
    if (previous.current === copied) return;
    previous.current = copied;
    if (reduced) { fade.setValue(1); return; }
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 120, easing: Easing.ease, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [copied, fade, reduced]);

  const small = kind === 'copy';
  const retry = kind === 'retry';
  const fg = disabled ? T.ink2 : copied ? '#FFFFFF' : small || retry ? T.link : T.ink;
  const bg = disabled ? '#E6E8EC' : copied ? T.ink : kind === 'primary' ? '#FF5A4A' : retry || kind === 'plain' ? 'transparent' : '#FFFFFF';
  const border = disabled ? '#E6E8EC' : copied ? T.ink : kind === 'primary' ? '#FF5A4A' : retry || kind === 'plain' ? 'transparent' : 'rgba(17,17,17,.28)';
  let minHeight = small ? 44 : kind === 'primary' ? 52 : 48;
  if (dialog) minHeight = 48;
  if (retry) minHeight = 44;

  return (
    <Pressable
      ref={innerRef}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel || label}
      accessibilityHint={hint}
      {...a11yState({ disabled })}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      {...webData({ inviteControl: copied ? 'copied' : kind === 'primary' ? 'primary' : retry || kind === 'plain' ? 'plain' : 'secondary' })}
      style={({ pressed }) => [{
        minHeight,
        minWidth: small ? (narrow ? 104 : 112) : 44,
        width: small || kind === 'plain' ? undefined : '100%',
        flexShrink: 0,
        borderRadius: 999,
        paddingVertical: small || dialog ? 8 : 10,
        paddingHorizontal: small ? (narrow ? 8 : 12) : dialog ? 12 : 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: small ? (narrow ? 4 : 6) : 10,
        borderWidth: retry ? 0 : 1,
        borderColor: border,
        backgroundColor: bg,
        transform: [{ scale: pressed && !disabled && !reduced ? 0.98 : 1 }],
      } as ViewStyle, style]}
    >
      <Animated.View style={{ opacity: reduced ? 1 : fade, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: small ? (narrow ? 4 : 6) : 10, flexShrink: 1 }}>
        {copied ? <InviteIcon name="check" size={small ? 16 : 21} color={fg} />
          : icon ? <InviteIcon name={icon} size={small ? 16 : 21} color={fg} /> : null}
        <Text style={[BODY_700, {
          color: fg, fontSize: small ? 14 : kind === 'primary' ? 16 : 15,
          lineHeight: small ? 20 : 22, textAlign: 'center', flexShrink: 1,
          textDecorationLine: retry ? 'underline' : 'none',
        }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export const DISPLAY_INVITE = { ...DISPLAY, letterSpacing: -0.3, ...(Platform.OS === 'web' ? { wordSpacing: '0.04em' } : {}) } as any;
