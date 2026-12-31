import React, { useEffect, useId, useRef } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { INVITE_COPY } from '../../constants/boostDraftStrings';
import { BODY, BODY_700, T } from './BoostKit';
import { DISPLAY_INVITE, InviteIcon, heading, webData } from './InviteKit';

export function InviteDialog({
  title, description, wide, reduced, onClose, returnFocus, subject, field, children, kind,
}: {
  title: string;
  description: string;
  wide: boolean;
  reduced: boolean;
  onClose: () => void;
  returnFocus: any;
  subject?: string;
  field?: { value: string; label: string; manual?: boolean };
  children: React.ReactNode;
  kind: string;
}) {
  const insets = useSafeAreaInsets();
  const id = useId().replace(/:/g, '');
  const titleId = 'invite-dialog-title-' + id;
  const descId = 'invite-dialog-desc-' + id;
  const anim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const titleRef = useRef<any>(null);
  const fieldRef = useRef<any>(null);
  const dialogRef = useRef<any>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const returnRef = useRef(returnFocus);
  const manual = !!field?.manual;

  const focusInitial = () => {
    if (Platform.OS === 'web') {
      if (manual && fieldRef.current) {
        fieldRef.current.focus?.();
        const el = fieldRef.current;
        if (typeof el.select === 'function') el.select();
        else el.setSelectionRange?.(0, field?.value.length ?? 0);
      } else titleRef.current?.focus?.();
    } else {
      AccessibilityFocus(titleRef.current);
    }
  };

  useEffect(() => {
    if (reduced) anim.setValue(1);
    else {
      anim.setValue(0);
      Animated.timing(anim, { toValue: 1, duration: 180, easing: Easing.ease, useNativeDriver: Platform.OS !== 'web' }).start();
    }
    const timer = setTimeout(focusInitial, Platform.OS === 'web' ? 0 : 100);
    return () => clearTimeout(timer);
    // Each dialog kind resets focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return () => {};
    }
    const changed: { el: HTMLElement; inert: string | null; hidden: string | null }[] = [];
    const hide = () => {
      const dialog: HTMLElement | null = dialogRef.current;
      if (!dialog) return;
      // Hide every branch of the page that does not contain this dialog.
      let node: HTMLElement | null = dialog;
      while (node && node.parentElement && node !== document.body) {
        const parent: HTMLElement = node.parentElement;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === node || !(sibling instanceof HTMLElement)) continue;
          if (sibling.tagName === 'SCRIPT' || sibling.tagName === 'STYLE' || sibling.hasAttribute('data-invite-live')) continue;
          if (changed.some((c) => c.el === sibling)) continue;
          changed.push({ el: sibling, inert: sibling.getAttribute('inert'), hidden: sibling.getAttribute('aria-hidden') });
          sibling.setAttribute('inert', '');
          sibling.setAttribute('aria-hidden', 'true');
        }
        node = parent;
      }
    };
    hide();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog: HTMLElement | null = dialogRef.current;
      if (!dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((el) => el.getAttribute('aria-disabled') !== 'true');
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (active === first || active === titleRef.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      for (const c of changed) {
        if (c.inert === null) c.el.removeAttribute('inert'); else c.el.setAttribute('inert', c.inert);
        if (c.hidden === null) c.el.removeAttribute('aria-hidden'); else c.el.setAttribute('aria-hidden', c.hidden);
      }
      const target = returnRef.current;
      setTimeout(() => {
        const other = document.querySelector('[data-testid="invite-fallback-dialog"]');
        if (!other && target) {
          try { target.focus?.(); } catch { /* control unmounted */ }
        }
      }, 0);
    };
  }, []);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View
        pointerEvents="box-none"
        style={{
          flex: 1, opacity: anim, backgroundColor: 'rgba(17,17,17,.52)',
          justifyContent: wide ? 'center' : 'flex-end', alignItems: wide ? 'center' : 'stretch',
          ...(Platform.OS === 'web' ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10000 } as any) : {}),
        }}
      >
        <Pressable
          onPress={onClose}
          accessible={false}
          focusable={false}
          aria-hidden
          {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as any) : {})}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
        <Animated.View
          ref={dialogRef}
          testID="invite-fallback-dialog"
          role="dialog"
          aria-modal
          accessibilityViewIsModal
          accessibilityLabel={Platform.OS === 'web' ? undefined : title}
          {...(Platform.OS === 'web' ? ({ 'aria-labelledby': titleId, 'aria-describedby': descId } as any) : {})}
          style={{
            width: wide ? 500 : '100%', maxWidth: '100%', maxHeight: '100%',
            backgroundColor: T.card, borderWidth: 1, borderColor: T.line,
            ...(wide ? { borderRadius: 16 } : { borderTopLeftRadius: 20, borderTopRightRadius: 20 }),
            transform: [{ translateY: reduced ? 0 : anim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingTop: wide ? 24 : 20,
              paddingHorizontal: wide ? 24 : 16,
              paddingBottom: wide ? 24 : 20 + insets.bottom + (insets.bottom ? 0 : 4),
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
              <Text
                ref={titleRef}
                nativeID={titleId}
                {...heading(2)}
                {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as any) : {})}
                {...webData({ inviteDialogTitle: 'true' })}
                style={[DISPLAY_INVITE, { flex: 1, color: T.ink, fontSize: 23, lineHeight: 28, paddingTop: 4 }]}
              >{title}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={INVITE_COPY.close}
                onPress={onClose}
                {...webData({ inviteControl: 'plain' })}
                style={{ width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: -2, marginRight: -8 }}
              >
                <InviteIcon name="x" size={22} />
              </Pressable>
            </View>
            <Text nativeID={descId} style={[BODY, { fontSize: 14, lineHeight: 21, color: T.ink2 }]}>{description}</Text>
            {subject ? (
              <View>
                <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink, marginBottom: 4 }]}>{INVITE_COPY.subjectLabel}</Text>
                <Text selectable style={[BODY, { fontSize: 14, lineHeight: 21, color: T.ink2 }]}>{subject}</Text>
              </View>
            ) : null}
            {field ? (
              <TextInput
                ref={fieldRef}
                value={field.value}
                editable={false}
                multiline
                selectTextOnFocus
                accessibilityLabel={field.label}
                numberOfLines={manual ? (field.value.length > 160 ? 8 : 3) : 5}
                scrollEnabled={!manual ? false : field.value.length > 300}
                style={[BODY, {
                  width: '100%', backgroundColor: T.canvas, borderWidth: 1, borderColor: 'rgba(17,17,17,.12)',
                  borderRadius: 12, padding: 12, fontSize: 16, lineHeight: 22, color: T.ink,
                  minHeight: (manual ? (field.value.length > 160 ? 8 : 3) : 5) * 22 + 26,
                  maxHeight: 280, textAlignVertical: 'top',
                }]}
              />
            ) : null}
            {children}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

function AccessibilityFocus(ref: any) {
  if (!ref) return;
  try {
    const { AccessibilityInfo } = require('react-native');
    AccessibilityInfo.sendAccessibilityEvent?.(ref, 'focus');
  } catch { /* modal accessibility still applies */ }
}
