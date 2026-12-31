/** CTO-245: native expiry date picker using the already-installed @react-native-community/datetimepicker. */
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Feather } from '../VectorIcons';
import { OFFER_COPY as T } from '../../constants/offerLinksCopy';
import { OfferText as Text } from './OfferMotion';

function parse(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : null;
}

export default function OfferNativeDatePicker({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: boolean }) {
  const [open, setOpen] = useState(false);
  // Android uses its Material dialog, which opens as soon as the picker mounts.
  const DateTimePicker = Platform.OS === 'web' ? null : require('@react-native-community/datetimepicker').default;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  const current = parse(value);
  const shown = current
    ? current.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : T.expiryPlaceholder;

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable testID="offer-expiry" accessibilityRole="button" accessibilityLabel={T.expiryLabel + ': ' + shown}
          accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)}
          style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: error ? 1.5 : 1, borderColor: error ? '#B3261E' : 'rgba(17,17,17,.24)', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff' }}>
          <Text style={{ fontSize: 16, color: current ? '#111111' : '#5F6368' }}>{shown}</Text>
          <Feather name="calendar" size={18} color="#111111" />
        </Pressable>
        {value ? (
          <Pressable accessibilityRole="button" accessibilityLabel={T.expiryClear} onPress={() => { onChange(''); setOpen(false); }}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={18} color="#111111" />
          </Pressable>
        ) : null}
      </View>
      {open && DateTimePicker ? (
        <View>
          <DateTimePicker
            value={current && current >= tomorrow ? current : new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 12)}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            minimumDate={tomorrow}
            themeVariant="light"
            onChange={(event: any, d?: Date) => {
              if (Platform.OS !== 'ios') setOpen(false);
              if (event?.type === 'dismissed' || !d) return;
              const pad = (n: number) => String(n).padStart(2, '0');
              onChange([d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-'));
            }}
          />
          {Platform.OS === 'ios' ? (
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: '#C62F28' }}>{T.done}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
