import React from 'react';
import { View, Text, Pressable, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { MoneyField } from './MoneyField';
import { DepositValue, DepositMode, checkDeposit, formatMoney, NY_DEPOSIT_CAP_NOTE } from '@/utils/money';

import { palette } from '../constants/tokens';
const ACCENT = palette.coral;

const CHOICES: { mode: DepositMode; label: string; sub: string }[] = [
  { mode: 'none', label: 'No deposit', sub: 'Renters pay no security deposit' },
  { mode: 'required', label: 'Deposit required', sub: "You agree the amount with the renter later" },
  { mode: 'amount', label: 'Set amount', sub: "Up to one month's rent" },
];

export interface DepositFieldProps {
  value: DepositValue;
  onChange: (value: DepositValue) => void;
  rent: number | null | undefined;
  /** Deposit loaded from the listing being edited; an unchanged legacy amount above the cap is kept. */
  original?: DepositValue | null;
  style?: StyleProp<ViewStyle>;
  /** Hide the section label (when the parent already shows one). */
  hideLabel?: boolean;
}

/** Host security deposit: No deposit / Deposit required / Set amount (capped at one month's rent, NY law). */
export function DepositField({ value, onChange, rent, original, style, hideLabel }: DepositFieldProps) {
  const { theme, isDark } = useTheme();
  const text = theme?.text || (isDark ? '#FFFFFF' : '#1A1A1A');
  const muted = theme?.textSecondary || (isDark ? '#A0A0A0' : '#6B6B6B');
  const bg = theme?.inputBackground || (isDark ? '#2A2A2A' : '#F2F2F7');
  const border = theme?.border || (isDark ? '#2A2A2A' : '#E5E5EA');
  const check = checkDeposit(value, rent, original);
  const rentOk = rent != null && rent > 0;

  return (
    <View style={style}>
      {hideLabel ? null : <Text style={[s.label, { color: text }]}>Security Deposit</Text>}
      <View style={s.choices} accessibilityRole="radiogroup">
        {CHOICES.map((c) => {
          const selected = value.mode === c.mode;
          return (
            <Pressable
              key={c.mode}
              testID={`deposit-mode-${c.mode}`}
              onPress={() => onChange({ mode: c.mode, amount: c.mode === 'amount' ? value.amount : null })}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              accessibilityLabel={c.label}
              style={[s.choice, { backgroundColor: bg, borderColor: selected ? ACCENT : border }, selected && s.choiceSelected]}
            >
              <View style={[s.radio, { borderColor: selected ? ACCENT : muted }]}>
                {selected ? <View style={s.radioDot} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.choiceLabel, { color: text }]}>{c.label}</Text>
                <Text style={[s.choiceSub, { color: muted }]}>{c.sub}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {value.mode === 'amount' ? (
        <View style={{ marginTop: 12 }}>
          <MoneyField
            testID="deposit-amount"
            value={value.amount}
            onChange={(n) => onChange({ mode: 'amount', amount: n })}
            placeholder={rentOk ? formatMoney(rent).slice(1) : '1,850'}
            accessibilityLabel="Security deposit amount"
            error={check.ok ? null : check.message}
          />
          <View style={s.shortcutRow}>
            <Pressable
              testID="deposit-same-as-rent"
              disabled={!rentOk}
              onPress={() => rentOk && onChange({ mode: 'amount', amount: Math.round(rent!) })}
              accessibilityRole="button"
              accessibilityLabel="Set deposit to one month's rent"
              style={[s.shortcut, { borderColor: ACCENT, opacity: rentOk ? 1 : 0.5 }]}
            >
              <Text style={[s.shortcutText, { color: ACCENT }]}>
                Same as 1 month's rent{rentOk ? ` (${formatMoney(rent)})` : ''}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <Text style={[s.note, { color: muted }]}>{NY_DEPOSIT_CAP_NOTE}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  choices: { gap: 8 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  choiceSelected: { backgroundColor: 'rgba(255,107,107,0.08)' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENT },
  choiceLabel: { fontSize: 15, fontWeight: '600' },
  choiceSub: { fontSize: 12, marginTop: 2 },
  shortcutRow: { flexDirection: 'row', marginTop: 10 },
  shortcut: { borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  shortcutText: { fontSize: 14, fontWeight: '600' },
  note: { fontSize: 12, marginTop: 10 },
});

export default DepositField;
