import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle, LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { MoneyField } from './MoneyField';
import {
  BUDGET_NO_LIMIT, BUDGET_SLIDER_MAX, budgetToFraction, fractionToBudget, formatBudget,
  thumbLeftForFraction, thumbCenterForFraction, fractionForPointerX, fractionAfterDrag,
} from '@/utils/money';

import { palette } from '../constants/tokens';
const ACCENT = palette.coral;
const THUMB = 28;

export interface BudgetRangeSliderProps {
  minValue: number | null | undefined;
  maxValue: number | null | undefined;
  onMinChange?: (value: number) => void;
  onMaxChange: (value: number) => void;
  /** Hide the Min handle and box (screens that only filter by a maximum). */
  hideMin?: boolean;
  /** Show "$1,000 — $2,500/mo" above the slider. Default true. */
  showDisplay?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * Required-answer mode (matching gaps, Dec 15 2026): nothing chosen yet. Shows "Not set yet", parks the handle mid-track, leaves the
   * box empty with "Enter amount", and an empty box no longer means "no limit". Off by default (every existing screen unchanged).
   */
  unset?: boolean;
  /** Replace the "Leave Max empty for no limit." line; null hides it. */
  hint?: string | null;
}

const UNSET_PARK = 2000;

/**
 * Two-handle budget range: $0 to $10,000+, where the top of the track means "no limit" (saved as 10001,
 * the value used before). Built in JS with gesture-handler + reanimated (already in the app), so it ships
 * by OTA and works on web. Typed values are kept exactly as typed (never snapped to the slider step).
 */
export function BudgetRangeSlider({
  minValue, maxValue, onMinChange, onMaxChange, hideMin = false, showDisplay = true, style, testID, unset = false, hint,
}: BudgetRangeSliderProps) {
  const { theme, isDark } = useTheme();
  const text = theme?.text || (isDark ? '#FFFFFF' : '#1A1A1A');
  const muted = theme?.textSecondary || (isDark ? '#A0A0A0' : '#6B6B6B');
  const trackBg = isDark ? '#3A3A3C' : '#E5E5EA';

  const [width, setWidth] = useState(0);
  const widthSV = useSharedValue(0);
  const minF = useSharedValue(budgetToFraction(minValue ?? 0, 'min'));
  const maxF = useSharedValue(budgetToFraction(unset ? UNSET_PARK : (maxValue ?? BUDGET_NO_LIMIT), 'max'));
  const startF = useSharedValue(0);

  // Latest props for gesture callbacks (created once).
  const latest = useRef({ minValue, maxValue, onMinChange, onMaxChange });
  latest.current = { minValue, maxValue, onMinChange, onMaxChange };

  useEffect(() => { minF.value = budgetToFraction(minValue ?? 0, 'min'); }, [minValue, minF]);
  useEffect(() => { maxF.value = budgetToFraction(unset ? UNSET_PARK : (maxValue ?? BUDGET_NO_LIMIT), 'max'); }, [maxValue, maxF, unset]);

  const commit = useCallback((handle: 'min' | 'max', fraction: number) => {
    const { minValue: curMin, maxValue: curMax, onMinChange: setMin, onMaxChange: setMax } = latest.current;
    const v = fractionToBudget(fraction, handle);
    if (handle === 'min') {
      // Keep min below max (unless max is no limit).
      const max = curMax ?? BUDGET_NO_LIMIT;
      const capped = max < BUDGET_NO_LIMIT && v >= max ? Math.max(0, max - 50) : v;
      minF.value = budgetToFraction(capped, 'min');
      if (capped !== curMin) setMin?.(capped);
    } else {
      const min = curMin ?? 0;
      let next = v;
      if (next < BUDGET_NO_LIMIT && next <= min) next = Math.min(BUDGET_SLIDER_MAX, min + 50);
      if (next >= BUDGET_SLIDER_MAX && min >= BUDGET_SLIDER_MAX - 50) next = BUDGET_NO_LIMIT;
      maxF.value = budgetToFraction(next, 'max');
      if (next !== curMax) setMax(next);
    }
  }, [minF, maxF]);

  const makePan = (handle: 'min' | 'max') => {
    const f = handle === 'min' ? minF : maxF;
    return Gesture.Pan()
      .runOnJS(true)
      .minDistance(0)
      .hitSlop({ top: 12, bottom: 12, left: 12, right: 12 })
      .onBegin(() => { startF.value = f.value; })
      .onUpdate((e) => {
        const w = widthSV.value;
        if (w <= 0) return;
        f.value = fractionAfterDrag(startF.value, e.translationX, w, THUMB);
      })
      .onEnd(() => { commit(handle, f.value); })
      .onFinalize((_e, success) => { if (!success) commit(handle, f.value); });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const minPan = useMemo(() => makePan('min'), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const maxPan = useMemo(() => makePan('max'), []);

  const tap = useMemo(() => Gesture.Tap().runOnJS(true).onEnd((e) => {
    const w = widthSV.value;
    if (w <= 0) return;
    const f = fractionForPointerX(e.x, w, THUMB);
    const { minValue: curMin } = latest.current;
    if (hideMin) { commit('max', f); return; }
    const dMin = Math.abs(f - budgetToFraction(curMin ?? 0, 'min'));
    const dMax = Math.abs(f - maxF.value);
    commit(dMin <= dMax ? 'min' : 'max', f);
  }), [commit, hideMin, maxF, widthSV]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setWidth(w);
    widthSV.value = w;
  };

  // Handles are laid out inside the track: at fraction 0 the handle's left edge is at 0, at fraction 1 ("no limit"
  // for Max) its right edge is at the track's right edge, so both handles are always fully visible.
  const minThumbStyle = useAnimatedStyle(() => ({ left: thumbLeftForFraction(minF.value, widthSV.value, THUMB) }));
  const maxThumbStyle = useAnimatedStyle(() => ({ left: thumbLeftForFraction(maxF.value, widthSV.value, THUMB) }));
  const fillStyle = useAnimatedStyle(() => {
    const a = thumbCenterForFraction(hideMin ? 0 : minF.value, widthSV.value, THUMB);
    const b = thumbCenterForFraction(maxF.value, widthSV.value, THUMB);
    return { left: a, width: Math.max(0, b - a) };
  });

  // Typed boxes: keep exactly what was typed (no snapping). Empty max = no limit.
  const [minText, setMinText] = useState<number | null>(minValue ?? null);
  const [maxText, setMaxText] = useState<number | null>(maxValue != null && maxValue < BUDGET_NO_LIMIT ? maxValue : null);
  useEffect(() => { setMinText(minValue ?? null); }, [minValue]);
  useEffect(() => { setMaxText(maxValue != null && maxValue < BUDGET_NO_LIMIT ? maxValue : null); }, [maxValue]);

  const commitMinText = () => {
    const v = minText == null ? 0 : Math.max(0, Math.round(minText));
    onMinChange?.(v);
  };
  const commitMaxText = () => {
    if (maxText == null || maxText <= 0) { if (!unset) onMaxChange(BUDGET_NO_LIMIT); return; }
    onMaxChange(maxText > BUDGET_SLIDER_MAX ? BUDGET_NO_LIMIT : Math.round(maxText));
  };

  const maxIsNoLimit = !unset && (maxValue == null || maxValue >= BUDGET_NO_LIMIT);
  // Show what is typed in the boxes right away (the value is committed on blur), so typing a minimum never flashes "$0".
  const liveMin = minText == null ? (minValue ?? 0) : minText;
  const liveMaxTyped = maxText != null && maxText > 0;
  const liveMaxNoLimit = liveMaxTyped ? (maxText as number) > BUDGET_SLIDER_MAX : maxIsNoLimit;
  const liveMax = liveMaxTyped ? (maxText as number) : maxValue;
  const display = unset && !liveMaxTyped ? 'Not set yet' : `${hideMin ? '' : `${formatBudget(liveMin)} — `}${liveMaxNoLimit ? '$10,000+' : formatBudget(liveMax)}/mo`;
  const rangeError = !hideMin && !maxIsNoLimit && (minValue ?? 0) > (maxValue ?? 0)
    ? 'Minimum cannot be higher than maximum' : null;

  return (
    <View style={style} testID={testID || 'budget-range-slider'}>
      {showDisplay ? <Text style={s.display}>{display}</Text> : null}

      <GestureDetector gesture={tap}>
        <View style={s.trackArea} onLayout={onLayout}>
          <View style={[s.track, { backgroundColor: trackBg }]} />
          {width > 0 ? <Animated.View style={[s.fill, fillStyle]} /> : null}
          {!hideMin ? (
            <GestureDetector gesture={minPan}>
              <Animated.View
                testID="budget-thumb-min"
                accessibilityRole="adjustable"
                accessibilityLabel={`Minimum budget ${formatBudget(minValue ?? 0)}`}
                style={[s.thumb, minThumbStyle]}
              />
            </GestureDetector>
          ) : null}
          <GestureDetector gesture={maxPan}>
            <Animated.View
              testID="budget-thumb-max"
              accessibilityRole="adjustable"
              accessibilityLabel={unset ? "Maximum budget, not set yet" : `Maximum budget ${maxIsNoLimit ? "$10,000+" : formatBudget(maxValue)}`}
              style={[s.thumb, maxThumbStyle]}
            />
          </GestureDetector>
        </View>
      </GestureDetector>
      <View style={s.scaleRow}>
        <Text style={[s.scale, { color: muted }]}>$0</Text>
        <Text style={[s.scale, { color: muted }]}>$10,000+</Text>
      </View>

      <View style={s.inputs}>
        {!hideMin ? (
          <View style={s.col}>
            <Text style={[s.inputLabel, { color: muted }]}>Min</Text>
            <MoneyField
              testID="budget-min-input"
              value={minText}
              onChange={setMinText}
              onBlur={commitMinText}
              placeholder="0"
              accessibilityLabel="Minimum budget"
            />
          </View>
        ) : null}
        {!hideMin ? <Text style={[s.dash, { color: muted }]}>—</Text> : null}
        <View style={s.col}>
          <Text style={[s.inputLabel, { color: muted }]}>{hideMin ? 'Max budget' : 'Max'}</Text>
          <MoneyField
            testID="budget-max-input"
            value={maxText}
            onChange={setMaxText}
            onBlur={commitMaxText}
            placeholder={unset ? 'Enter amount' : 'No limit'}
            hidePrefix={maxText == null && !unset}
            accessibilityLabel="Maximum budget"
          />
        </View>
      </View>
      {rangeError ? <Text style={s.error}>{rangeError}</Text> : null}
      {hint === null ? null : <Text style={[s.hint, { color: muted }]}>{hint ?? 'Leave Max empty for no limit.'}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  display: { fontSize: 18, fontWeight: '700', color: '#C62F28', marginBottom: 8, textAlign: 'center' },
  trackArea: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3 },
  fill: { position: 'absolute', height: 6, borderRadius: 3, backgroundColor: ACCENT },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: ACCENT,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  scaleRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  scale: { fontSize: 14 },
  inputs: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 12 },
  col: { flex: 1 },
  inputLabel: { fontSize: 14, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  dash: { width: 28, textAlign: 'center', paddingBottom: 14, fontSize: 18 },
  error: { color: '#B91C1C', fontSize: 14, marginTop: 6 },
  hint: { fontSize: 14, marginTop: 6 },
});

export default BudgetRangeSlider;
