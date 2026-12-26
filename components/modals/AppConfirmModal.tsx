import React from 'react';
import { View, Modal, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from '../VectorIcons';
import { ThemedText } from '../ThemedText';
import { BorderRadius } from '../../constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { palette, opaque } from '../../constants/tokens';
const ACCENT = palette.coral;
// Designer R1 / M1: the dialog card is always opaque, and the confirm label always reaches 4.5:1.
const CARD_FALLBACK = '#1E1E1E';

export type ConfirmVariant = 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
  showCancel?: boolean;
}

interface Props extends ConfirmOptions {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const VARIANT_CONFIG: Record<ConfirmVariant, { icon: string; color: string; fill: string; onFill: string }> = {
  danger: { icon: 'alert-triangle', color: '#EF4444', fill: palette.red, onFill: palette.white },     // 6.47:1
  warning: { icon: 'alert-circle', color: '#F59E0B', fill: palette.amber, onFill: palette.ink },     // 8.31:1
  info: { icon: 'info', color: ACCENT, fill: palette.coral, onFill: palette.ink },                   // 6.43:1
  success: { icon: 'check-circle', color: '#22C55E', fill: palette.green, onFill: palette.ink },     // 7.83:1
};

export function AppConfirmModal({ visible,
  title,
  message,
  confirmText = 'OK',
  cancelText = 'Cancel',
  variant = 'info',
  showCancel = true,
  onConfirm,
  onCancel }: Props) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const config = VARIANT_CONFIG[variant] || VARIANT_CONFIG.info;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={showCancel ? onCancel : undefined} />
        <View style={styles.card} accessibilityViewIsModal accessibilityRole="alert" accessibilityLabel={`${title}. ${message}`} testID="app-confirm-card">
          <View style={[styles.iconWrap, { backgroundColor: config.color + '18' }]}>
            <Feather name={config.icon as any} size={24} color={config.color} />
          </View>

          <ThemedText style={styles.title}>{title}</ThemedText>
          <ThemedText style={styles.message}>{message}</ThemedText>

          <View style={styles.actions}>
            {showCancel ? (
              <Pressable style={styles.cancelBtn} onPress={onCancel} accessibilityRole="button" accessibilityLabel={cancelText}>
                <ThemedText style={styles.cancelText}>{cancelText}</ThemedText>
              </Pressable>
            ) : null}
            <Pressable
              style={[
                styles.confirmBtn,
                { backgroundColor: config.fill },
                !showCancel ? { flex: 1 } : null,
              ]}
              onPress={onConfirm}
              accessibilityRole="button"
              accessibilityLabel={confirmText}
            >
              <ThemedText style={[styles.confirmText, { color: config.onFill }]}>{confirmText}</ThemedText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  card: {
    backgroundColor: opaque(theme.card, opaque(theme.background, CARD_FALLBACK)),
    borderRadius: 20,
    padding: 28,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    fontWeight: '400',
    color: theme.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
});


