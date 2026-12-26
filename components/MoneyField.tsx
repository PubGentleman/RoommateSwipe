import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet, StyleProp, ViewStyle, TextStyle, Platform } from 'react-native';
import { webVar } from '@/constants/webThemeVars';
import { useTheme } from '@/hooks/useTheme';
import { formatMoneyDigits, parseMoneyInput } from '@/utils/money';

import { palette } from '../constants/tokens';
const ACCENT = palette.coral;

export interface MoneyFieldProps {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  /** Inline error shown under the field. */
  error?: string | null;
  /** Short hint shown under the field when there is no error. */
  hint?: string | null;
  /** Suffix inside the field, e.g. "/mo". */
  suffix?: string;
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  testID?: string;
  autoFocus?: boolean;
  /** Called when the field loses focus. */
  onBlur?: () => void;
  /** Hide the $ prefix (e.g. when the empty field shows a "No limit" placeholder). */
  hidePrefix?: boolean;
}

/**
 * Money input: $ prefix, comma formatting while typing, numeric keypad, whole dollars.
 * Used for host rent and deposit on the phone app and the website, and for budget Min/Max boxes.
 */
export function MoneyField({
  value, onChange, placeholder, accessibilityLabel, error, hint, suffix, editable = true,
  style, inputStyle, testID, autoFocus, onBlur, hidePrefix,
}: MoneyFieldProps) {
  const { theme, isDark } = useTheme();
  const [text, setText] = useState(() => formatMoneyDigits(value ?? null));
  const [focused, setFocused] = useState(false);

  // Keep the text in step when the value changes from outside (shortcut buttons, loading a listing).
  useEffect(() => {
    const current = parseMoneyInput(text);
    const next = value == null ? null : value;
    if (current !== next) setText(formatMoneyDigits(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const isWeb = Platform.OS === 'web';
  const textColor = isWeb ? webVar('ink') : (theme?.text || (isDark ? '#FFFFFF' : '#1A1A1A'));
  const muted = isWeb ? webVar('ink3') : (theme?.textSecondary || (isDark ? '#A0A0A0' : '#6B6B6B'));
  const bg = isWeb ? webVar('bg2') : (theme?.inputBackground || (isDark ? '#2A2A2A' : '#F2F2F7'));
  const border = error ? '#E5484D' : focused ? ACCENT : (isWeb ? webVar('line') : (theme?.border || (isDark ? '#2A2A2A' : '#E5E5EA')));

  return (
    <View style={style}>
      <View style={[s.box, { backgroundColor: bg, borderColor: border }, !editable && { opacity: 0.6 }]}>
        {hidePrefix ? null : <Text style={[s.prefix, { color: muted }]}>$</Text>}
        <TextInput
          testID={testID}
          value={text}
          editable={editable}
          autoFocus={autoFocus}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); onBlur?.(); }}
          onChangeText={(t) => {
            const digits = t.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 7);
            const n = digits ? parseInt(digits, 10) : null;
            setText(digits ? n!.toLocaleString('en-US') : '');
            onChange(n);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder={placeholder}
          placeholderTextColor={muted}
          accessibilityLabel={accessibilityLabel}
          style={[s.input, { color: textColor }, inputStyle]}
        />
        {suffix ? <Text style={[s.suffix, { color: muted }]}>{suffix}</Text> : null}
      </View>
      {error ? (
        <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>
      ) : hint ? (
        <Text style={[s.hint, { color: muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  prefix: { fontSize: 18, fontWeight: '600' },
  input: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    paddingVertical: 12,
    minWidth: 0,
    // @ts-ignore web only
    outlineStyle: 'none',
  },
  suffix: { fontSize: 14, fontWeight: '500' },
  error: { color: '#E5484D', fontSize: 13, marginTop: 6 },
  hint: { fontSize: 13, marginTop: 6 },
});

export default MoneyField;
