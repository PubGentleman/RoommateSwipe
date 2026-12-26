import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import {
  subscribeConfirms,
  subscribePrompts,
  type ConfirmModalRequest,
  type PromptModalRequest,
} from '../screens/web/_actions';
import { palette } from '../constants/tokens';

const VARIANT_META = {
  danger: { icon: 'alert-triangle', color: '#EF4444', fill: palette.red, onFill: '#FFFFFF', defaultTitle: 'Confirm action', defaultConfirm: 'Confirm' },
  warning: { icon: 'alert-circle', color: '#F59E0B', fill: palette.amber, onFill: palette.ink, defaultTitle: 'Are you sure?', defaultConfirm: 'Continue' },
  info: { icon: 'info', color: palette.coral, fill: palette.coral, onFill: palette.ink, defaultTitle: 'Confirm', defaultConfirm: 'Confirm' },
  success: { icon: 'check-circle', color: '#22C55E', fill: palette.green, onFill: palette.ink, defaultTitle: 'Confirm', defaultConfirm: 'Continue' },
} as const;

type QueueItem =
  | { kind: 'confirm'; req: ConfirmModalRequest }
  | { kind: 'prompt'; req: PromptModalRequest };

/**
 * In-app confirmation & text prompt modal host for web (replaces browser confirm()/prompt()).
 * Visual style matches components/modals/AppConfirmModal.
 */
export function WebConfirmHost() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [inputValue, setInputValue] = useState('');
  const active = queue[0] ?? null;
  const inputRef = useRef<TextInput | null>(null);

  useEffect(() => {
    const unsubConfirm = subscribeConfirms((req) => {
      setQueue((q) => [...q, { kind: 'confirm', req }]);
    });
    const unsubPrompt = subscribePrompts((req) => {
      setQueue((q) => [...q, { kind: 'prompt', req }]);
    });
    return () => {
      unsubConfirm();
      unsubPrompt();
    };
  }, []);

  useEffect(() => {
    if (active?.kind === 'prompt') {
      setInputValue(active.req.defaultValue ?? '');
      setTimeout(() => { try { inputRef.current?.focus(); } catch { /* ignore */ } }, 40);
    }
  }, [active]);

  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, inputValue]);

  const close = (accepted: boolean) => {
    if (!active) return;
    setQueue((q) => q.slice(1));
    if (active.kind === 'confirm') {
      active.req.resolve(accepted);
    } else {
      active.req.resolve(accepted ? inputValue : null);
    }
  };

  if (!active) return null;

  const isPrompt = active.kind === 'prompt';
  const variant = !isPrompt ? (active.req.variant || 'info') : 'info';
  const meta = VARIANT_META[variant] || VARIANT_META.info;
  const title = active.req.title || meta.defaultTitle;
  const confirmLabel = active.req.confirmText || meta.defaultConfirm;
  const cancelLabel = active.req.cancelText || 'Cancel';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => close(false)}
    >
      <View style={s.overlay} testID="web-confirm-host">
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(false)} accessibilityLabel="Close dialog" />
        <View
          style={s.card}
          accessibilityViewIsModal
          accessibilityRole="alert"
          accessibilityLabel={`${title}. ${active.req.message}`}
          testID={isPrompt ? 'web-prompt-card' : 'web-confirm-card'}
        >
          <View style={[s.iconWrap, { backgroundColor: meta.color + '18' }]}>
            <Feather name={(isPrompt ? 'edit-3' : meta.icon) as any} size={22} color={meta.color} />
          </View>
          <Text style={s.title}>{title}</Text>
          <Text style={s.message}>{active.req.message}</Text>

          {isPrompt ? (
            <TextInput
              ref={inputRef}
              value={inputValue}
              onChangeText={setInputValue}
              placeholder={active.req.placeholder || ''}
              placeholderTextColor="#94A3B8"
              style={s.input}
              onSubmitEditing={() => close(true)}
              returnKeyType="done"
              accessibilityLabel={title}
              testID="web-prompt-input"
            />
          ) : null}

          <View style={s.actions}>
            <Pressable
              style={s.cancelBtn}
              onPress={() => close(false)}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              testID="web-confirm-cancel"
            >
              <Text style={s.cancelText}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              style={[s.confirmBtn, { backgroundColor: meta.fill }]}
              onPress={() => close(true)}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              testID="web-confirm-ok"
            >
              <Text style={[s.confirmText, { color: meta.onFill }]}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 26,
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 50px rgba(15,23,42,0.22)' } as any) : {}),
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
    textAlign: 'center',
    marginBottom: 20,
  },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
    marginBottom: 20,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
