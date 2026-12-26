import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  Modal,
  ActivityIndicator,
  Platform,
  ScrollView,
} from 'react-native';
import { Feather } from './VectorIcons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { MoneyField } from './MoneyField';
import { checkRent, checkDeposit, NY_DEPOSIT_CAP_NOTE, formatMoney } from '@/utils/money';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../constants/tokens';
const LEASE_OPTIONS = [
  { value: 'month-to-month', label: 'Month-to-Month' },
  { value: '3 months', label: '3 Months' },
  { value: '6 months', label: '6 Months' },
  { value: '12 months', label: '12 Months' },
];

interface BookingOfferModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (data: {
    moveInDate: string;
    leaseLength: string;
    monthlyRent: number;
    securityDeposit: number;
    note: string;
  }) => Promise<void>;
  address: string;
  defaultRent: number;
}

export const BookingOfferModal: React.FC<BookingOfferModalProps> = ({ visible,
  onClose,
  onSubmit,
  address,
  defaultRent }) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const [moveInDate, setMoveInDate] = useState<Date>(new Date(Date.now() + 30 * 86400000));
  const [leaseLength, setLeaseLength] = useState('12 months');
  // Keep the listing rent exactly; the deposit defaults to one month's rent (NY cap), not 2x.
  const initialRent = Math.round(defaultRent || 2000);
  const [rent, setRent] = useState<number | null>(initialRent);
  const [deposit, setDeposit] = useState<number | null>(initialRent);
  const depositTouched = React.useRef(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);

  const formatDate = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const handleSubmit = async () => {
    if (submitting) return;
    if (!rent || !checkRent(rent, initialRent).ok) return;
    if (deposit != null && !checkDeposit({ mode: 'amount', amount: deposit }, rent).ok) return;
    setSubmitting(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await onSubmit({
        moveInDate: moveInDate.toISOString().split('T')[0],
        leaseLength,
        monthlyRent: rent ?? 0,
        securityDeposit: deposit ?? 0,
        note: note.trim(),
      });
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title}>Send Booking Offer</Text>
        <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled>

        <Text style={styles.label}>Property</Text>
        <View style={styles.readOnlyField}>
          <Feather name="home" size={14} color="rgba(255,255,255,0.4)" />
          <Text style={styles.readOnlyText} numberOfLines={2}>{address}</Text>
        </View>

        <Text style={styles.label}>Move-in Date</Text>
        <Pressable style={styles.pickerBtn} onPress={() => setShowDatePicker(true)}>
          <Feather name="calendar" size={16} color={palette.coral} />
          <Text style={styles.pickerBtnText}>{formatDate(moveInDate)}</Text>
        </Pressable>
        {showDatePicker ? (
          <DateTimePicker
            value={moveInDate}
            mode="date"
            minimumDate={new Date()}
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            themeVariant="dark"
            onChange={(_, d) => {
              setShowDatePicker(Platform.OS === 'ios');
              if (d) setMoveInDate(d);
            }}
          />
        ) : null}

        <Text style={styles.label}>Lease Length</Text>
        <View style={styles.leaseRow}>
          {LEASE_OPTIONS.map(opt => (
            <Pressable
              key={opt.value}
              style={[styles.leaseChip, leaseLength === opt.value ? styles.leaseChipActive : null]}
              onPress={() => { setLeaseLength(opt.value); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
            >
              <Text style={[styles.leaseChipText, leaseLength === opt.value ? styles.leaseChipTextActive : null]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.moneyRow}>
          <View style={styles.moneyField}>
            <Text style={styles.label}>Monthly Rent</Text>
            <MoneyField
              testID="offer-rent"
              value={rent}
              onChange={(n) => {
                setRent(n);
                if (!depositTouched.current) setDeposit(n);
              }}
              placeholder="1,850"
              suffix="/mo"
              accessibilityLabel="Monthly rent"
              error={rent != null && !checkRent(rent, initialRent).ok ? checkRent(rent, initialRent).message : null}
            />
          </View>
          <View style={styles.moneyField}>
            <Text style={styles.label}>Security Deposit</Text>
            <MoneyField
              testID="offer-deposit"
              value={deposit}
              onChange={(n) => { depositTouched.current = true; setDeposit(n); }}
              placeholder="None"
              accessibilityLabel="Security deposit"
              error={deposit != null && rent != null && deposit > rent ? `Max ${formatMoney(rent)}` : null}
              hint={NY_DEPOSIT_CAP_NOTE}
            />
          </View>
        </View>

        <Text style={styles.label}>Note (optional)</Text>
        <TextInput
          style={styles.textInput}
          placeholder="Any details for the renter..."
          placeholderTextColor="rgba(255,255,255,0.3)"
          value={note}
          onChangeText={setNote}
          maxLength={200}
          multiline
        />

        <Pressable style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.submitBtnText}>Send Booking Offer</Text>
          )}
        </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center', marginTop: 12, marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '700', color: theme.text, marginBottom: 16 },
  label: {
    fontSize: 12, fontWeight: '600', color: theme.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8, marginTop: 8,
  },
  readOnlyField: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 12,
    padding: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  readOnlyText: { fontSize: 14, color: theme.textSecondary, flex: 1 },
  pickerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12,
    padding: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  pickerBtnText: { fontSize: 15, color: theme.text, fontWeight: '500' },
  leaseRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  leaseChip: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  leaseChipActive: { backgroundColor: 'rgba(255,107,91,0.15)', borderColor: palette.coral },
  leaseChipText: { fontSize: 13, color: theme.textSecondary },
  leaseChipTextActive: { color: palette.coral, fontWeight: '600' },
  moneyRow: { flexDirection: 'row', gap: 12 },
  moneyField: { flex: 1 },
  moneyDisplay: {
    fontSize: 16, fontWeight: '700', color: palette.coral,
    textAlign: 'center', marginBottom: 6,
  },
  textInput: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12,
    padding: 14, color: theme.text, fontSize: 14, minHeight: 50,
  },
  submitBtn: {
    backgroundColor: palette.coral, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center', marginTop: 20,
  },
  submitBtnText: { color: theme.text, fontSize: 16, fontWeight: '700' },
});
