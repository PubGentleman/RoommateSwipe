import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
} from 'react-native';
import { Feather } from '../../../components/VectorIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { BudgetRangeSlider } from '../../../components/BudgetRangeSlider';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../../constants/tokens';
const ROOM_TYPES = [
  { id: 'private', icon: 'lock' as const, label: 'Private Room', desc: 'Your own space with shared common areas' },
  { id: 'shared', icon: 'users' as const, label: 'Shared Room', desc: 'Share a bedroom to save on rent' },
  { id: 'apartment', icon: 'home' as const, label: 'Full Apartment', desc: 'An entire place to yourself' },
];

interface PreferencesStepProps {
  onSubmit: (prefs: { budgetMin: number; budgetMax: number; roomTypes: string[] }) => void;
}

export const PreferencesStep: React.FC<PreferencesStepProps> = ({ onSubmit }) => {
  const { theme } = useTheme();
  const s = useMemo(() => createStyles(theme), [theme]);
  const [budgetMin, setBudgetMin] = useState(1000);
  const [budgetMax, setBudgetMax] = useState(2500);
  const [roomTypes, setRoomTypes] = useState<string[]>([]);

  const toggleRoomType = useCallback((id: string) => {
    setRoomTypes(prev =>
      prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]
    );
  }, []);

  const handleContinue = useCallback(() => {
    onSubmit({ budgetMin, budgetMax, roomTypes });
  }, [budgetMin, budgetMax, roomTypes, onSubmit]);

  return (
    <View style={s.container}>
      <Text style={s.headline}>Your preferences</Text>
      <Text style={s.subheadline}>Help us find your perfect match</Text>

      <View style={s.section}>
        <Text style={s.fieldLabel}>MONTHLY BUDGET</Text>
        <BudgetRangeSlider
          minValue={budgetMin}
          maxValue={budgetMax}
          onMinChange={setBudgetMin}
          onMaxChange={setBudgetMax}
          height={160}
        />
      </View>

      <View style={s.section}>
        <Text style={s.fieldLabel}>ROOM TYPE (SELECT ALL THAT APPLY)</Text>
        <View style={s.roomCards}>
          {ROOM_TYPES.map((rt) => {
            const isActive = roomTypes.includes(rt.id);
            return (
              <Pressable
                key={rt.id}
                style={[s.roomCard, isActive ? s.roomCardActive : null]}
                onPress={() => toggleRoomType(rt.id)}
              >
                <View style={[s.roomIconWrap, isActive ? s.roomIconWrapActive : null]}>
                  <Feather name={rt.icon} size={20} color={isActive ? palette.coral : theme.textFaint} />
                </View>
                <View style={s.roomTextWrap}>
                  <Text style={[s.roomLabel, isActive ? s.roomLabelActive : null]}>
                    {rt.label}
                  </Text>
                  <Text style={s.roomDesc}>{rt.desc}</Text>
                </View>
                {isActive ? (
                  <View style={s.roomCheck}>
                    <Feather name="check" size={16} color={palette.coral} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <Pressable onPress={handleContinue}>
        <LinearGradient
          colors={[palette.coral, '#e83a2a']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.continueBtn}
        >
          <Text style={s.continueBtnText}>Continue</Text>
          <Feather name="arrow-right" size={16} color={theme.text} />
        </LinearGradient>
      </Pressable>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  headline: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
    marginBottom: 8,
    textAlign: 'center',
  },
  subheadline: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    marginBottom: 28,
  },
  section: {
    marginBottom: 28,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 12,
  },
  roomCards: {
    gap: 12,
  },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  roomCardActive: {
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderColor: palette.coral,
  },
  roomIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomIconWrapActive: {
    backgroundColor: 'rgba(255,107,91,0.2)',
  },
  roomTextWrap: {
    flex: 1,
    gap: 2,
  },
  roomLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  roomLabelActive: {
    color: theme.text,
  },
  roomDesc: {
    fontSize: 12,
    color: theme.textFaint,
    lineHeight: 16,
  },
  roomCheck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,107,91,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  continueBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: 0.2,
  },
});
