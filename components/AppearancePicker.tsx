import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { a11yState } from '../utils/a11y';
import { useThemeContext } from '@/contexts/ThemeContext';
import { THEME_OPTIONS } from '@/contexts/themePreference';
import { MIN_TAP, MIN_TEXT } from '@/constants/tokens';

/** Settings → Appearance: Light / Dark / System (default System). Saved per device. */
export function AppearancePicker() {
  const { theme, themePreference, setThemePreference, systemColorScheme } = useThemeContext();
  return (
    <View testID="appearance-picker">
      <Text style={[s.heading, { color: theme.text }]} accessibilityRole="header">Appearance</Text>
      <View style={[s.group, { backgroundColor: theme.card, borderColor: theme.border }]} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {THEME_OPTIONS.map((o, i) => {
          const on = themePreference === o.value;
          return (
            <Pressable key={o.value} onPress={() => setThemePreference(o.value)} testID={`appearance-${o.value}`}
              accessibilityRole="radio" {...a11yState({ checked: on, selected: on })} accessibilityLabel={o.label} accessibilityHint={o.hint}
              style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.label, { color: theme.text }]}>{o.label}</Text>
                <Text style={[s.hint, { color: theme.textSecondary }]}>
                  {o.value === 'system' ? `${o.hint} (now ${systemColorScheme})` : o.hint}
                </Text>
              </View>
              <View style={[s.radio, { borderColor: on ? theme.primary : theme.textFaint }]}>
                {on ? <View style={[s.dot, { backgroundColor: theme.primary }]} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  group: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, minHeight: MIN_TAP + 12, gap: 12 },
  label: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: MIN_TEXT, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
