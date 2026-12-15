import React from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Feather } from './VectorIcons';
import { depositLabel, resolveListingDeposit } from '@/utils/money';

/**
 * "Deposit: $1,850" / "Deposit required" / "No deposit" for a listing. Renders nothing if the host never said.
 * Reads the draft 186 columns when set, otherwise the legacy description lines.
 */
export function depositLabelForProperty(p: any): string | null {
  if (!p) return null;
  // Mapped Property (depositMode) or a raw listings row (deposit_mode); otherwise the legacy description lines.
  if (p.depositMode || p.deposit_mode) {
    return depositLabel(resolveListingDeposit({ deposit_mode: p.depositMode ?? p.deposit_mode, security_deposit: p.securityDeposit ?? p.security_deposit, description: p.description }));
  }
  return depositLabel(resolveListingDeposit({ description: p.description }));
}

/** Description without the legacy deposit marker lines, so the deposit isn't shown twice. */
export { stripDepositLines } from '@/utils/money';

export function DepositLine({ property, color, style }: { property: any; color?: string; style?: StyleProp<ViewStyle> }) {
  const label = depositLabelForProperty(property);
  if (!label) return null;
  return (
    <View style={[s.row, style]} testID="listing-deposit-line">
      <Feather name="dollar-sign" size={14} color={color || '#6B6B6B'} />
      <Text style={[s.text, color ? { color } : null]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  text: { fontSize: 14, fontWeight: '600' },
});

export default DepositLine;
