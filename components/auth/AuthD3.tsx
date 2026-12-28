import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Platform, ScrollView, BackHandler, StatusBar, useWindowDimensions, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../VectorIcons';
import { WebBrandLogo } from '../WebBrandLogo';
import { AUTH_D3 as D, AUTH_TAP, AUTH_INPUT_H, AUTH_BTN_H, AUTH_FONT_DISPLAY, AUTH_FONT_BODY, AUTH_CARD_SHADOW } from '../../theme/authD3';

export { D as AUTH };

const isWeb = Platform.OS === 'web';
const ripple = Platform.OS === 'android' ? { color: 'rgba(17,17,17,0.12)' } : undefined;

/** Web auth page: slim white top bar + centered floating card. No sidebar and no route hooks. */
export function WebAuthLayout({ children, onLogin, maxWidth = 440, cardTestID, testID, overlay }: {
  children: React.ReactNode; onLogin?: () => void; maxWidth?: number; cardTestID?: string; testID?: string; overlay?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const mobile = width < 768;
  return (
    <View style={s.page} testID={testID}>
      {overlay}
      <View style={s.webBar} role="banner">
        <View style={[s.webBarIn, { paddingHorizontal: mobile ? 16 : 24 }]}>
          <View style={[s.logoBox, { alignSelf: 'center' }]}><WebBrandLogo height={mobile ? 30 : 34} /></View>
          {onLogin ? (
            <Pressable accessibilityRole="link" onPress={onLogin} style={s.quietLogin}>
              <Text style={s.quietLoginText}>Log in</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.webScroll, { paddingHorizontal: mobile ? 16 : 24, paddingVertical: mobile ? 20 : 40 }]} keyboardShouldPersistTaps="handled">
        <View role="main" testID={cardTestID} style={[s.card, { maxWidth, paddingVertical: mobile ? 24 : 32, paddingHorizontal: mobile ? 20 : 32 }]}>
          <View style={[s.logoBox, { marginBottom: 16 }]}><WebBrandLogo height={36} /></View>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * Native auth page (iOS + Android): safe-area top bar with back + coral logo, floating white card.
 * Pass ScrollComponent to keep the keyboard-aware scroll view.
 */
export function NativeAuthLayout({ children, onBack, ScrollComponent }: { children: React.ReactNode; onBack?: () => void; ScrollComponent?: any }) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== 'android' || !onBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);
  const Scroller: any = ScrollComponent || ScrollView;
  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={D.canvas} />
      <View style={[s.nativeBar, !onBack && { paddingLeft: 20 }]}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" android_ripple={Platform.OS === 'android' ? { color: 'rgba(17,17,17,0.12)', borderless: true } : undefined} style={s.nativeBack}>
            <Feather name="arrow-left" size={22} color={D.ink} />
          </Pressable>
        ) : null}
        <WebBrandLogo height={28} linkHome={false} />
      </View>
      <Scroller
        style={s.page}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 20, paddingBottom: insets.bottom + 32, flexGrow: 1 }}
      >
        {/* Shadow lives on the outer wrapper so Android elevation is never clipped. */}
        <View style={[s.card, s.nativeCard]}>{children}</View>
      </Scroller>
    </View>
  );
}

export function AuthTitle({ children, center }: { children: React.ReactNode; center?: boolean }) {
  return <Text accessibilityRole="header" style={[s.title, center && s.center]}>{children}</Text>;
}
export function AuthSub({ children, center, style }: { children: React.ReactNode; center?: boolean; style?: any }) {
  return <Text style={[s.sub, center && s.center, style]}>{children}</Text>;
}
export function AuthStrong({ children }: { children: React.ReactNode }) {
  return <Text style={s.strong}>{children}</Text>;
}
export function AuthLabel({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.label, style]}>{children}</Text>;
}
export function AuthHint({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.hint, style]}>{children}</Text>;
}

export function AuthIcon({ name, size = 72 }: { name: string; size?: number }) {
  return (
    <View style={[s.icon, { width: size, height: size }]}>
      <Feather name={name} size={Math.round(size * 0.4)} color={D.link} />
    </View>
  );
}

export function AuthInput({ right, style, onFocus, onBlur, ...props }: TextInputProps & { right?: React.ReactNode }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.inputWrap, focused && s.inputFocused]}>
      <TextInput
        placeholderTextColor={D.muted}
        {...props}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        style={[s.input, style]}
      />
      {right}
    </View>
  );
}

export function EyeToggle({ shown, onPress, label }: { shown: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} android_ripple={Platform.OS === 'android' ? { color: 'rgba(17,17,17,0.12)', borderless: true } : undefined} style={s.eye}>
      <Feather name="eye" size={20} color={shown ? D.link : D.muted} />
      {shown ? <View pointerEvents="none" style={s.eyeSlash} /> : null}
    </Pressable>
  );
}

export function AuthButton({ label, onPress, variant = 'primary', disabled, style }: {
  label: string; onPress?: () => void; variant?: 'primary' | 'outline'; disabled?: boolean; style?: any;
}) {
  const primary = variant === 'primary';
  return (
    <View style={[s.btnClip, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={onPress}
        android_ripple={ripple}
        style={({ pressed }) => [s.btn, primary ? s.btnPrimary : s.btnOutline, { opacity: disabled ? 0.55 : pressed && Platform.OS !== 'android' ? 0.85 : 1 }]}
      >
        <Text style={s.btnText}>{label}</Text>
      </Pressable>
    </View>
  );
}

export function AuthLink({ label, onPress, underline, style }: { label: string; onPress: () => void; underline?: boolean; style?: any }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} android_ripple={ripple} style={[s.link, style]}>
      <Text style={[s.linkText, underline && { textDecorationLine: 'underline' }]}>{label}</Text>
    </Pressable>
  );
}

export function AuthError({ children }: { children: React.ReactNode }) {
  return <Text accessibilityRole="alert" style={s.error}>{children}</Text>;
}

export function AuthNotice({ children, tone = 'neutral', alert, style }: { children: React.ReactNode; tone?: 'neutral' | 'success' | 'error'; alert?: boolean; style?: any }) {
  const bg = tone === 'success' ? D.successBg : tone === 'error' ? D.errorBg : D.canvas;
  const fg = tone === 'success' ? D.success : tone === 'error' ? D.error : D.muted;
  return (
    <View accessibilityRole={alert ? 'alert' : undefined} style={[s.notice, { backgroundColor: bg }, style]}>
      <View style={{ marginTop: 2 }}><Feather name={tone === 'success' ? 'check-circle' : tone === 'error' ? 'alert-circle' : 'info'} size={16} color={fg} /></View>
      <Text style={[s.noticeText, { color: fg }]}>{children}</Text>
    </View>
  );
}

export function AuthRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={s.rule}>
      <Feather name={ok ? 'check' : 'circle'} size={16} color={ok ? D.success : D.muted} />
      <Text style={[s.ruleText, ok && { color: D.success, fontWeight: '600' }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: D.canvas },
  webBar: { backgroundColor: D.card, borderBottomWidth: 1, borderBottomColor: D.hairline },
  webBarIn: { width: '100%', maxWidth: 1200, alignSelf: 'center', minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logoBox: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  quietLogin: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  quietLoginText: { fontSize: 15, fontWeight: '600', color: D.ink, ...AUTH_FONT_BODY },
  webScroll: { flexGrow: 1, alignItems: 'center' },
  card: { width: '100%', backgroundColor: D.card, borderRadius: D.radius, borderWidth: 1, borderColor: D.hairline, ...AUTH_CARD_SHADOW },
  nativeBar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, minHeight: AUTH_TAP + 12 },
  nativeBack: { width: AUTH_TAP, height: AUTH_TAP, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  nativeCard: { paddingVertical: 24, paddingHorizontal: 20, maxWidth: 480, alignSelf: 'center' },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: D.ink, letterSpacing: -0.4, ...AUTH_FONT_DISPLAY },
  sub: { fontSize: 15, lineHeight: 22, color: D.muted, marginTop: 8, ...AUTH_FONT_BODY },
  center: { textAlign: 'center' },
  strong: { fontWeight: '700', color: D.ink },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: D.ink, marginTop: 20, marginBottom: 8, ...AUTH_FONT_BODY },
  hint: { fontSize: 14, lineHeight: 20, color: D.muted, textAlign: 'center', marginTop: 16, ...AUTH_FONT_BODY },
  icon: { borderRadius: 999, backgroundColor: D.coralTint, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', minHeight: AUTH_INPUT_H, borderRadius: 12, borderWidth: 1.5, borderColor: D.inputBorder, backgroundColor: D.card },
  inputFocused: { borderColor: D.link, ...(isWeb ? ({ boxShadow: `0 0 0 1px ${D.link}` } as any) : {}) },
  input: { flex: 1, minWidth: 0, minHeight: AUTH_INPUT_H - 3, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: D.ink, ...AUTH_FONT_BODY, ...(isWeb ? ({ outlineStyle: 'none' } as any) : {}) },
  eye: { width: AUTH_TAP, height: AUTH_TAP, alignItems: 'center', justifyContent: 'center', marginRight: 2 },
  eyeSlash: { position: 'absolute', width: 22, height: 2, backgroundColor: D.link, transform: [{ rotate: '-45deg' }] },
  btnClip: { width: '100%', borderRadius: 999, overflow: 'hidden' },
  btn: { minHeight: AUTH_BTN_H, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: D.coral },
  btnOutline: { backgroundColor: D.card, borderWidth: 1.5, borderColor: D.outline },
  btnText: { fontSize: 15, fontWeight: '700', color: D.onCoral, textAlign: 'center', ...AUTH_FONT_BODY },
  link: { minHeight: AUTH_TAP, minWidth: AUTH_TAP, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', borderRadius: 999, overflow: 'hidden' },
  linkText: { fontSize: 15, fontWeight: '700', color: D.link, textAlign: 'center', ...AUTH_FONT_BODY },
  error: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: D.error, marginTop: 8, ...AUTH_FONT_BODY },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 12, marginTop: 16 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, ...AUTH_FONT_BODY },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  ruleText: { flex: 1, fontSize: 14, lineHeight: 20, color: D.muted, ...AUTH_FONT_BODY },
});
