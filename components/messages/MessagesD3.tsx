/**
 * CTO-63 Phase B: Messages UI pieces built to Designer spec 09-messages (MESSAGES-SPEC.md, messages.css).
 * Shared by mobile web, desktop web, iOS and Android.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Image, StyleSheet, Modal, Platform, Animated, Easing, AccessibilityInfo, useWindowDimensions } from 'react-native';
import { Feather } from '../VectorIcons';
import {
  MSG_PI_A11Y, MSG_VERIFIED_A11Y, MSG_OPTIONS, MSG_CANCEL, MSG_LEAVING, MSG_LEAVE, MSG_ADD_LISTING,
} from '../../constants/messagesCopy';

export const M3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  secondary: '#4A4F55',
  tint: '#FFF1EF',
  outgoingBorder: 'rgba(255,90,74,0.22)',
  coral: '#FF5A4A',
  link: '#C62F28',
  destructive: '#C62F28',
  verified: '#1D4ED8',
  avatarBg: '#E6E8EC',
  hairline: 'rgba(17,17,17,0.06)',
  hairlineStrong: 'rgba(17,17,17,0.08)',
  chipBorder: 'rgba(17,17,17,0.12)',
  pillBorder: 'rgba(17,17,17,0.16)',
} as const;

const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : undefined;
const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;

export function MessagesAvatar({ uri, name, size }: { uri?: string | null; name?: string | null; size: number }) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: M3.avatarBg }} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: M3.avatarBg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: M3.ink, fontSize: Math.max(14, Math.round(size * 0.34)), fontWeight: '700', fontFamily: BODY }}>{initials}</Text>
    </View>
  );
}

/** Default verified badge: icon only, accessible label "Verified" (spec §3.1). */
export function VerifiedIcon({ verified, size = 16 }: { verified?: boolean; size?: number }) {
  if (!verified) return null;
  return (
    <View accessible accessibilityLabel={MSG_VERIFIED_A11Y} testID="chat-verified-badge" style={{ marginLeft: 4 }}>
      <Feather name="check-circle" size={size} color={M3.verified} />
    </View>
  );
}

export function PiPill({ onPress, compact }: { onPress: () => void; compact?: boolean }) {
  const { width } = useWindowDimensions();
  const circle = compact || width <= 359;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={MSG_PI_A11Y}
      testID="chat-pi-pill"
      style={({ focused }: any) => [d.piPill, circle ? d.piPillCircle : null, focused ? d.focus : null]}
    >
      <Text style={d.piGlyph}>π</Text>
      {circle ? null : <Text style={d.piLabel}>Pi</Text>}
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, testID, expanded }: { icon: any; label: string; onPress: () => void; testID?: string; expanded?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      {...(expanded === undefined ? {} : { accessibilityState: { expanded } })}
      style={({ focused }: any) => [d.iconButton, focused ? d.focus : null]}
    >
      <Feather name={icon} size={22} color={M3.ink} />
    </Pressable>
  );
}

export type ThreadMenuItem = { id: string; label: string; icon: any; destructive?: boolean; onPress: () => void };

/** ⋮ menu. Web: dropdown under ⋮. iOS/Android: bottom action sheet titled "Options" with Cancel. */
export function ThreadMenu({ visible, items, onClose, anchorTop = 60 }: { visible: boolean; items: ThreadMenuItem[]; onClose: () => void; anchorTop?: number }) {
  const sheet = Platform.OS !== 'web';
  const refs = useRef<any[]>([]);
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const nodes = refs.current.filter(Boolean);
      const idx = nodes.findIndex((n) => n === document.activeElement);
      const next = e.key === 'ArrowDown' ? (idx + 1) % nodes.length : (idx - 1 + nodes.length) % nodes.length;
      nodes[next]?.focus?.();
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    setTimeout(() => refs.current.filter(Boolean)[0]?.focus?.(), 0);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, onClose]);
  if (!visible) return null;
  const rows = items.map((it, i) => (
    <Pressable
      key={it.id}
      ref={(n: any) => { refs.current[i] = n; }}
      onPress={() => { onClose(); it.onPress(); }}
      accessibilityRole="menuitem"
      accessibilityLabel={it.label}
      testID={'chat-menu-' + it.id}
      style={({ focused }: any) => [d.menuItem, focused ? d.focus : null]}
    >
      <Feather name={it.icon} size={20} color={it.destructive ? M3.destructive : M3.ink} />
      <Text style={[d.menuLabel, it.destructive ? { color: M3.destructive } : null]}>{it.label}</Text>
    </Pressable>
  ));
  return (
    <Modal visible transparent animationType={sheet ? 'slide' : 'fade'} onRequestClose={onClose}>
      <Pressable style={[d.menuBackdrop, sheet ? d.sheetBackdrop : null]} onPress={onClose} accessibilityLabel="Close options" accessibilityRole="button">
        {sheet ? (
          <Pressable style={d.sheet} onPress={() => {}} accessibilityViewIsModal role={'menu' as any} testID="chat-options-sheet">
            {Platform.OS === 'ios' ? <View style={d.grabber} /> : null}
            <Text style={d.sheetTitle} accessibilityRole="header">{MSG_OPTIONS}</Text>
            {rows}
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={MSG_CANCEL} style={d.menuItem} testID="chat-menu-cancel">
              <Text style={d.menuLabel}>{MSG_CANCEL}</Text>
            </Pressable>
          </Pressable>
        ) : (
          <Pressable style={[d.dropdown, { top: anchorTop }]} onPress={() => {}} accessibilityViewIsModal role={'menu' as any} accessibilityLabel={MSG_OPTIONS} testID="chat-options-menu">
            {rows}
          </Pressable>
        )}
      </Pressable>
    </Modal>
  );
}

/** Confirm dialog: bottom sheet on phones, centered dialog (max 400) on desktop. */
export function ConfirmDialog({ visible, title, body, confirmLabel, destructive, busy, onConfirm, onCancel }: {
  visible: boolean; title: string; body: string; confirmLabel: string; destructive?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const { width } = useWindowDimensions();
  const phone = Platform.OS !== 'web' || width < 768;
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, busy, onCancel]);
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onCancel(); }}>
      <View style={[d.dialogBackdrop, phone ? { justifyContent: 'flex-end' } : null]}>
        <View style={[d.dialog, phone ? d.dialogSheet : null]} accessibilityViewIsModal role={'dialog' as any} accessibilityLabel={title} testID="chat-confirm-dialog">
          <Text style={d.dialogTitle} accessibilityRole="header">{title}</Text>
          <Text style={d.dialogBody}>{body}</Text>
          {busy ? (
            <View style={[d.dialogBtn, d.dialogBusy]} accessibilityLiveRegion="polite" testID="chat-confirm-busy">
              <Text style={d.dialogBusyText}>{MSG_LEAVING}</Text>
            </View>
          ) : (
            <View style={d.dialogRow}>
              <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={MSG_CANCEL} style={({ focused }: any) => [d.dialogBtn, d.dialogCancel, focused ? d.focus : null]} testID="chat-confirm-cancel">
                <Text style={d.dialogCancelText}>{MSG_CANCEL}</Text>
              </Pressable>
              <Pressable onPress={onConfirm} accessibilityRole="button" accessibilityLabel={confirmLabel} style={({ focused }: any) => [d.dialogBtn, destructive ? d.dialogDestructive : d.dialogConfirm, focused ? d.focus : null]} testID="chat-confirm-ok">
                <Text style={destructive ? d.dialogDestructiveText : d.dialogConfirmText}>{confirmLabel}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

export function NoticeBar({ text, linkLabel, onLink, testID }: { text: string; linkLabel?: string; onLink?: () => void; testID?: string }) {
  return (
    <View style={d.notice} testID={testID || 'chat-notice'}>
      <Feather name="info" size={18} color={M3.ink} />
      <Text style={d.noticeText}>{text}</Text>
      {linkLabel && onLink ? (
        <Pressable onPress={onLink} accessibilityRole="link" accessibilityLabel={linkLabel} style={({ focused }: any) => [d.noticeLinkWrap, focused ? d.focus : null]} testID="chat-notice-link">
          <Text style={d.noticeLink}>{linkLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function SystemRow({ text, icon = 'log-out', testID }: { text: string; icon?: any; testID?: string }) {
  return (
    <View style={d.systemRow} testID={testID || 'chat-system-row'}>
      <Feather name={icon} size={14} color={M3.secondary} />
      <Text style={d.systemText}>{text}</Text>
    </View>
  );
}

export function DayDivider({ label }: { label: string }) {
  return <Text style={d.day}>{label}</Text>;
}

export function ReceiptLabel({ text, testID }: { text: string; testID?: string }) {
  return <Text style={d.seen} testID={testID || 'chat-receipt'}>{text}</Text>;
}

export function receiptTime(iso?: string | null): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function TypingRow({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) {
  const dots = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  const [reduce, setReduce] = useState(false);
  const first = (name || 'Someone').split(' ')[0];
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { if (alive) setReduce(!!v); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (reduce) return;
    const loops = dots.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 150),
      Animated.timing(v, { toValue: -3, duration: 360, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 0, duration: 360, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      Animated.delay(480 - i * 150),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [reduce]);
  return (
    <View style={d.typingRow} testID="chat-typing" accessible accessibilityLiveRegion="polite" accessibilityLabel={first + ' is typing'}>
      <MessagesAvatar uri={avatarUrl} name={name} size={28} />
      <View style={d.typingBubble} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {dots.map((v, i) => <Animated.View key={i} style={[d.dot, { transform: [{ translateY: v }] }]} />)}
      </View>
      <Text style={d.typingLabel}>{first} is typing…</Text>
    </View>
  );
}

export function UnreadBadge({ count, label }: { count: number; label?: string }) {
  if (!count || count <= 0) return null;
  return (
    <View style={d.ubadge} accessible accessibilityLabel={label || count + ' unread'} testID="chat-unread-badge">
      <Text style={d.ubadgeText}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

export function FilterChips({ value, onChange, superCount }: { value: string; onChange: (v: any) => void; superCount: number }) {
  const chips: { key: string; label: string; star?: boolean }[] = [
    { key: 'all', label: 'All' },
    { key: 'roommate', label: 'Roommate' },
    { key: 'host', label: 'Host' },
    { key: 'group', label: 'Group' },
    { key: 'super', label: 'Super', star: true },
  ];
  return (
    <View style={d.chips} accessibilityRole={'tablist' as any} accessibilityLabel="Filter conversations" testID="messages-filter-chips">
      {chips.map((c) => {
        const on = value === c.key;
        return (
          <Pressable
            key={c.key}
            onPress={() => onChange(c.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={c.star && superCount > 0 ? 'Super, ' + superCount : c.label}
            testID={'messages-filter-' + c.key}
            style={({ focused }: any) => [d.chip, on ? d.chipOn : null, focused ? d.focus : null]}
          >
            {c.star ? <Text style={d.star}>★</Text> : null}
            <Text style={[d.chipText, on ? d.chipTextOn : null]}>{c.label}</Text>
            {c.star && superCount > 0 ? (
              <View style={[d.ubadge, on ? { backgroundColor: '#FFFFFF' } : null]}>
                <Text style={[d.ubadgeText, on ? { color: M3.ink } : null]}>{superCount}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}


export function InboxSkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 10 }} testID="messages-loading-skeleton">
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={{
            height: 76,
            borderRadius: 16,
            backgroundColor: '#FFFFFF',
            borderWidth: 1,
            borderColor: M3.hairlineStrong,
            padding: 12,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E8E9EC' }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ width: '52%', height: 14, borderRadius: 7, backgroundColor: '#E8E9EC' }} />
            <View style={{ width: '78%', height: 12, borderRadius: 6, backgroundColor: '#F0F1F3' }} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function InboxEmptyCard({
  title = 'No messages yet',
  sub = 'Start a conversation with a roommate match or NYC host.',
  ctaLabel,
  onCta,
}: {
  title?: string;
  sub?: string;
  ctaLabel: string;
  onCta: () => void;
}) {
  return (
    <View
      testID="messages-empty"
      style={{
        marginHorizontal: 16,
        marginTop: 8,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: M3.hairlineStrong,
        paddingHorizontal: 20,
        paddingVertical: 32,
        alignItems: 'center',
        gap: 10,
      }}
    >
      <Text style={{ fontSize: 19, fontWeight: '800', color: M3.ink, textAlign: 'center', fontFamily: HEADING }}>
        {title}
      </Text>
      <Text style={{ fontSize: 14, color: M3.secondary, textAlign: 'center', lineHeight: 20, fontFamily: BODY }}>
        {sub}
      </Text>
      <Pressable
        onPress={onCta}
        accessibilityRole="button"
        accessibilityLabel={ctaLabel}
        testID="messages-browse-roommates"
        style={({ focused }: any) => [
          {
            minHeight: 48,
            borderRadius: 12,
            backgroundColor: M3.coral,
            paddingHorizontal: 20,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 6,
            ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
          },
          focused ? d.focus : null,
        ]}
      >
        <Text style={{ fontSize: 15, fontWeight: '700', color: M3.ink, fontFamily: BODY }}>{ctaLabel}</Text>
      </Pressable>
    </View>
  );
}

export function InboxErrorCard({
  message,
  onRetry,
}: {
  message?: string | null;
  onRetry: () => void;
}) {
  return (
    <View
      testID="messages-error"
      accessibilityRole="alert"
      style={{
        marginHorizontal: 16,
        marginTop: 8,
        backgroundColor: M3.tint,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: 'rgba(198,47,40,0.3)',
        padding: 16,
        gap: 10,
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: '700', color: M3.link, fontFamily: HEADING }}>
        Could not load messages
      </Text>
      <Text style={{ fontSize: 14, color: M3.secondary, lineHeight: 20, fontFamily: BODY }}>
        {message || 'Check your connection and try again.'}
      </Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Try again"
        testID="messages-retry"
        style={({ focused }: any) => [
          {
            alignSelf: 'flex-start',
            minHeight: 44,
            borderRadius: 12,
            backgroundColor: M3.coral,
            paddingHorizontal: 18,
            alignItems: 'center',
            justifyContent: 'center',
            ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
          },
          focused ? d.focus : null,
        ]}
      >
        <Text style={{ fontSize: 15, fontWeight: '700', color: M3.ink, fontFamily: BODY }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export { MSG_ADD_LISTING };

const d = StyleSheet.create({
  focus: { outlineStyle: 'solid', outlineWidth: 2, outlineColor: '#111111', outlineOffset: 2 } as any,
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  piPill: { height: 44, minWidth: 44, paddingLeft: 10, paddingRight: 12, borderRadius: 999, backgroundColor: M3.coral, flexDirection: 'row', alignItems: 'center', gap: 4 },
  piPillCircle: { width: 44, paddingLeft: 0, paddingRight: 0, justifyContent: 'center' },
  piGlyph: { color: M3.ink, fontSize: 18, fontWeight: '800', fontFamily: HEADING },
  piLabel: { color: M3.ink, fontSize: 15, fontWeight: '800', fontFamily: HEADING },
  menuBackdrop: { flex: 1 },
  sheetBackdrop: { justifyContent: 'flex-end', backgroundColor: 'rgba(17,17,17,0.4)' },
  dropdown: { position: 'absolute', right: 12, minWidth: 220, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: M3.hairlineStrong, paddingVertical: 6, shadowColor: '#111111', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 6 } as any,
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8, paddingBottom: 24 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#D1D5DB', marginBottom: 8 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: M3.ink, paddingHorizontal: 20, paddingVertical: 8, fontFamily: HEADING },
  menuItem: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  menuLabel: { fontSize: 16, color: M3.ink, fontFamily: BODY },
  dialogBackdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.4)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 400, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: M3.hairlineStrong },
  dialogSheet: { maxWidth: '100%', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, marginBottom: -16, marginHorizontal: -16, width: undefined, alignSelf: 'stretch' },
  dialogTitle: { fontSize: 18, fontWeight: '700', color: M3.ink, marginBottom: 8, fontFamily: HEADING },
  dialogBody: { fontSize: 15, lineHeight: 21, color: M3.ink, marginBottom: 16, fontFamily: BODY },
  dialogRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  dialogBtn: { minHeight: 44, minWidth: 88, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  dialogCancel: { borderColor: M3.ink, backgroundColor: '#FFFFFF' },
  dialogCancelText: { color: M3.ink, fontSize: 15, fontWeight: '700' },
  dialogConfirm: { borderColor: M3.ink, backgroundColor: M3.ink },
  dialogConfirmText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  dialogDestructive: { borderColor: M3.destructive, backgroundColor: '#FFFFFF' },
  dialogDestructiveText: { color: M3.destructive, fontSize: 15, fontWeight: '700' },
  dialogBusy: { borderColor: M3.hairlineStrong, backgroundColor: M3.canvas, alignSelf: 'flex-end' },
  dialogBusyText: { color: M3.secondary, fontSize: 15, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: M3.hairlineStrong },
  noticeText: { flex: 1, color: M3.ink, fontSize: 15, lineHeight: 21, fontFamily: BODY },
  noticeLinkWrap: { minHeight: 44, justifyContent: 'center' },
  noticeLink: { color: M3.link, textDecorationLine: 'underline', fontSize: 15, fontWeight: '600' },
  systemRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  systemText: { color: M3.secondary, fontSize: 14, fontFamily: BODY },
  day: { textAlign: 'center', color: M3.secondary, fontSize: 14, marginVertical: 12, fontFamily: BODY },
  seen: { color: M3.secondary, fontSize: 14, textAlign: 'right', marginTop: 4, fontFamily: BODY },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  typingBubble: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: M3.hairlineStrong, borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: M3.secondary },
  typingLabel: { color: M3.secondary, fontSize: 14, fontFamily: BODY },
  ubadge: { minWidth: 24, height: 24, borderRadius: 999, backgroundColor: M3.coral, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  ubadgeText: { color: M3.ink, fontSize: 14, fontWeight: '800', fontFamily: BODY },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  chip: { minHeight: 44, borderRadius: 999, paddingHorizontal: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: M3.chipBorder, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipOn: { backgroundColor: M3.ink, borderColor: M3.ink },
  chipText: { fontSize: 15, fontWeight: '600', color: M3.ink, fontFamily: BODY },
  chipTextOn: { color: '#FFFFFF' },
  star: { color: M3.coral, fontSize: 15 },
});
