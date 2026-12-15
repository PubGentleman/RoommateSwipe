import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Platform, Pressable, Text, Modal, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from './ThemedText';
import { Feather } from './VectorIcons';
import { useTheme } from '@/hooks/useTheme';

const ACCENT = '#FF6B6B';

export const STANDARD_MIN_OPTIONS = [
  { label: '$500', value: 500 },
  { label: '$750', value: 750 },
  { label: '$1,000', value: 1000 },
  { label: '$1,250', value: 1250 },
  { label: '$1,500', value: 1500 },
  { label: '$1,750', value: 1750 },
  { label: '$2,000', value: 2000 },
  { label: '$2,500', value: 2500 },
  { label: '$3,000', value: 3000 },
  { label: '$3,500', value: 3500 },
  { label: '$4,000', value: 4000 },
  { label: '$4,500', value: 4500 },
  { label: '$5,000', value: 5000 },
];

export const STANDARD_MAX_OPTIONS = [
  { label: '$1,000', value: 1000 },
  { label: '$1,500', value: 1500 },
  { label: '$2,000', value: 2000 },
  { label: '$2,500', value: 2500 },
  { label: '$3,000', value: 3000 },
  { label: '$3,500', value: 3500 },
  { label: '$4,000', value: 4000 },
  { label: '$4,500', value: 4500 },
  { label: '$5,000', value: 5000 },
  { label: '$5,500', value: 5500 },
  { label: '$6,000', value: 6000 },
  { label: '$7,000', value: 7000 },
  { label: '$8,000', value: 8000 },
  { label: '$10,000+', value: 10001 },
];

export const STANDARD_MAX_VALUE = 10001;

export function formatPriceDisplay(val: number): string {
  if (val >= 10001) return '$10,000+';
  return `$${val.toLocaleString()}`;
}

export function normalizeToOption(val: number, options: { value: number }[]): number {
  let closest = options[0].value;
  let minDiff = Math.abs(val - closest);
  for (const opt of options) {
    const diff = Math.abs(val - opt.value);
    if (diff < minDiff) {
      minDiff = diff;
      closest = opt.value;
    }
  }
  return closest;
}

/** Label shown on the closed native field. Falls back to a formatted price when the value isn't an option. */
export function optionLabel(options: { label: string; value: number }[], value: number): string {
  const hit = options.find(o => o.value === value);
  if (hit) return hit.label;
  return Number.isFinite(value) ? formatPriceDisplay(value) : '';
}

/** Index of the current value (or the closest option) so the list can open scrolled to it. */
export function selectedOptionIndex(options: { value: number }[], value: number): number {
  const exact = options.findIndex(o => o.value === value);
  if (exact >= 0) return exact;
  if (!options.length || !Number.isFinite(value)) return 0;
  const closest = normalizeToOption(value, options);
  return Math.max(0, options.findIndex(o => o.value === closest));
}

const isWeb = Platform.OS === 'web';
const OPTION_ROW_HEIGHT = 50;
const SHEET_LIST_MAX_HEIGHT = 380;

interface WebSpinnerProps {
  options: { label: string; value: number }[];
  selectedValue: number;
  onValueChange: (val: number) => void;
  height?: number;
}

const WebSpinnerPicker: React.FC<WebSpinnerProps> = ({ options, selectedValue, onValueChange }) => {
  const { theme, isDark } = useTheme();
  const selectStyle: any = {
    width: '100%',
    padding: '12px 14px',
    fontSize: 16,
    fontWeight: 600,
    color: theme?.text || (isDark ? '#FFFFFF' : '#1A1A1A'),
    backgroundColor: theme?.inputBackground || (isDark ? '#2A2A2A' : '#F2F2F7'),
    border: `1px solid ${theme?.border || 'rgba(0,0,0,0.08)'}`,
    borderRadius: 10,
    appearance: 'auto',
    cursor: 'pointer',
    outline: 'none',
    colorScheme: isDark ? 'dark' : 'light',
  };
  const optionStyle: any = {
    color: theme?.text || (isDark ? '#FFFFFF' : '#1A1A1A'),
    backgroundColor: theme?.card || (isDark ? '#1A1A1A' : '#FFFFFF'),
  };
  return (
    <View>
      {React.createElement('select', {
        value: String(selectedValue),
        onChange: (e: any) => onValueChange(Number(e.target.value)),
        style: selectStyle,
      }, options.map(opt =>
        React.createElement('option', { key: opt.value, value: String(opt.value), style: optionStyle }, opt.label)
      ))}
    </View>
  );
};

interface SpinnerPickerProps {
  options: { label: string; value: number }[];
  selectedValue: number;
  onValueChange: (val: number) => void;
  height?: number;
  /** Optional title for the native option sheet (e.g. "Security Deposit"). */
  title?: string;
}

/**
 * Native (iOS + Android): a tappable field showing the current value + chevron.
 * Tapping opens a bottom-sheet list. This replaces the iOS UIPickerView wheel, whose
 * rows rendered blank / collapsed to a single pill in the listing wizard (Dec 14 2026).
 */
const NativeOptionPicker: React.FC<SpinnerPickerProps> = ({ options, selectedValue, onValueChange, title }) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const listRef = useRef<ScrollView>(null);
  const index = selectedOptionIndex(options, selectedValue);
  const label = optionLabel(options, selectedValue);

  const fieldBg = theme?.inputBackground || (isDark ? '#2A2A2A' : '#F2F2F7');
  const sheetBg = theme?.cardElevated || theme?.card || (isDark ? '#222222' : '#FFFFFF');
  const text = theme?.text || (isDark ? '#FFFFFF' : '#1A1A1A');
  const muted = theme?.textSecondary || (isDark ? '#A0A0A0' : '#6B6B6B');
  const border = theme?.border || (isDark ? '#2A2A2A' : '#E5E5EA');

  useEffect(() => {
    if (!open) return;
    const y = Math.max(0, index * OPTION_ROW_HEIGHT - OPTION_ROW_HEIGHT * 2);
    const t = setTimeout(() => listRef.current?.scrollTo({ y, animated: false }), 30);
    return () => clearTimeout(t);
  }, [open, index]);

  const pick = (val: number) => {
    onValueChange(val);
    setOpen(false);
  };

  return (
    <View>
      <Pressable
        testID="option-picker-field"
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${title ? title + ': ' : ''}${label}. Tap to change`}
        accessibilityHint="Opens a list of options"
        style={({ pressed }) => [s.field, { backgroundColor: fieldBg, borderColor: border, opacity: pressed ? 0.8 : 1 }]}
      >
        <Text style={[s.fieldText, { color: text }]} numberOfLines={1}>{label}</Text>
        <Feather name="chevron-down" size={18} color={muted} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <View style={s.modalRoot}>
          <Pressable
            testID="option-picker-backdrop"
            style={[StyleSheet.absoluteFill, { backgroundColor: theme?.overlay || 'rgba(0,0,0,0.6)' }]}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <View
            testID="option-picker-sheet"
            style={[s.sheet, { backgroundColor: sheetBg, paddingBottom: Math.max(insets.bottom, 12) }]}
          >
            <View style={[s.handle, { backgroundColor: border }]} />
            <View style={s.sheetHeader}>
              <Text style={[s.sheetTitle, { color: text }]}>{title || 'Select'}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={[s.done, { color: ACCENT }]}>Done</Text>
              </Pressable>
            </View>
            <ScrollView
              ref={listRef}
              style={{ maxHeight: SHEET_LIST_MAX_HEIGHT }}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
            >
              {options.map((opt, i) => {
                const selected = i === index && opt.value === selectedValue;
                return (
                  <Pressable
                    key={opt.value}
                    testID={`option-picker-item-${opt.value}`}
                    onPress={() => pick(opt.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={opt.label}
                    style={({ pressed }) => [
                      s.optionRow,
                      { borderBottomColor: border },
                      selected && { backgroundColor: isDark ? 'rgba(255,107,107,0.14)' : 'rgba(255,107,107,0.10)' },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Text style={[s.optionText, { color: selected ? ACCENT : text, fontWeight: selected ? '700' : '500' }]}>
                      {opt.label}
                    </Text>
                    {selected ? <Feather name="check" size={20} color={ACCENT} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const SpinnerPicker: React.FC<SpinnerPickerProps> = (props) => {
  if (isWeb) {
    return <WebSpinnerPicker options={props.options} selectedValue={props.selectedValue} onValueChange={props.onValueChange} height={props.height} />;
  }
  return <NativeOptionPicker {...props} />;
};

interface PricePickerPairProps {
  minValue: number;
  maxValue: number;
  onMinChange: (val: number) => void;
  onMaxChange: (val: number) => void;
  showDisplay?: boolean;
  height?: number;
}

export const PricePickerPair: React.FC<PricePickerPairProps> = ({
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  showDisplay = true,
  height = 150,
}) => {
  const availableMaxOptions = STANDARD_MAX_OPTIONS.filter(o => o.value > minValue);

  const handleMinChange = (val: number) => {
    onMinChange(val);
    const validMax = STANDARD_MAX_OPTIONS.filter(o => o.value > val);
    if (maxValue <= val) {
      onMaxChange(validMax.length > 0 ? validMax[0].value : STANDARD_MAX_VALUE);
    }
  };

  const handleMaxChange = (val: number) => {
    onMaxChange(val);
    if (val <= minValue) {
      const validMin = STANDARD_MIN_OPTIONS.filter(o => o.value < val);
      if (validMin.length > 0) {
        onMinChange(validMin[validMin.length - 1].value);
      }
    }
  };

  return (
    <View>
      {showDisplay ? (
        <ThemedText style={s.display}>
          {formatPriceDisplay(minValue)} — {formatPriceDisplay(maxValue)}/mo
        </ThemedText>
      ) : null}
      <View style={s.row}>
        <View style={s.column}>
          <ThemedText style={s.label}>Min</ThemedText>
          <SpinnerPicker
            options={STANDARD_MIN_OPTIONS}
            selectedValue={minValue}
            onValueChange={handleMinChange}
            height={height}
            title="Minimum budget"
          />
        </View>
        <View style={s.dash}>
          <ThemedText style={s.dashText}>{'\u2014'}</ThemedText>
        </View>
        <View style={s.column}>
          <ThemedText style={s.label}>Max</ThemedText>
          <SpinnerPicker
            options={availableMaxOptions}
            selectedValue={maxValue}
            onValueChange={handleMaxChange}
            height={height}
            title="Maximum budget"
          />
        </View>
      </View>
    </View>
  );
};

interface SinglePricePickerProps {
  value: number;
  onChange: (val: number) => void;
  options: { label: string; value: number }[];
  label?: string;
  height?: number;
  /** Title for the native option sheet; defaults to `label`. */
  sheetTitle?: string;
}

export const SinglePricePicker: React.FC<SinglePricePickerProps> = ({
  value,
  onChange,
  options,
  label,
  height = 150,
  sheetTitle,
}) => (
  <View style={s.singleCol}>
    {label ? <ThemedText style={s.label}>{label}</ThemedText> : null}
    <SpinnerPicker
      options={options}
      selectedValue={value}
      onValueChange={onChange}
      height={height}
      title={sheetTitle || label}
    />
  </View>
);

const RENT_OPTIONS: { label: string; value: number }[] = [];
for (let v = 500; v <= 10000; v += 100) {
  RENT_OPTIONS.push({ label: `$${v.toLocaleString()}`, value: v });
}
RENT_OPTIONS.push({ label: '$10,000+', value: 10001 });

const DEPOSIT_OPTIONS: { label: string; value: number }[] = [
  { label: 'None', value: 0 },
];
for (let v = 500; v <= 20000; v += v < 5000 ? 500 : 1000) {
  DEPOSIT_OPTIONS.push({ label: `$${v.toLocaleString()}`, value: v });
}

export { RENT_OPTIONS, DEPOSIT_OPTIONS };

const s = StyleSheet.create({
  display: {
    fontSize: 18,
    fontWeight: '700',
    color: ACCENT,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  column: {
    flex: 1,
  },
  singleCol: {
    flex: 1,
    alignSelf: 'stretch',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    opacity: 0.6,
  },
  field: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldText: {
    fontSize: 17,
    fontWeight: '600',
    flexShrink: 1,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  done: {
    fontSize: 16,
    fontWeight: '600',
  },
  optionRow: {
    height: OPTION_ROW_HEIGHT,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
  optionText: {
    fontSize: 17,
  },
  dash: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 22,
  },
  dashText: {
    fontSize: 20,
    fontWeight: '600',
    opacity: 0.4,
  },
});
