import { WAVE2_D3 } from '../theme/wave2D3';
import { Wave2D3Shadow } from './Wave2D3Card';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../hooks/useTheme';
import * as Haptics from 'expo-haptics';
import type { RefinementQuestion } from '../utils/refinementQuestions';

import { palette } from '../constants/tokens';
interface Props {
  question: RefinementQuestion;
  onAnswer: (questionId: string, value: string) => void;
  onSkip: () => void;
}

export function AIQuestionCard({ question, onAnswer, onSkip }: Props) {
  'use no memo';
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const [selected, setSelected] = useState<string | null>(null);
  const [answered, setAnswered] = useState(false);

  async function handleAnswer(value: string) {
    if (answered) return;
    setSelected(value);
    setAnswered(true);
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setTimeout(() => {
      onAnswer(question.id, value);
    }, 600);
  }

  return (
    <Wave2D3Shadow style={{ width: '100%' }}><View style={styles.card}>
      <LinearGradient
        colors={['#FFE9E6', '#FFE9E6']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientHeader}
      >
        <View style={styles.headerRow}>
          <View style={styles.aiLabel}>
            <Feather name="cpu" size={14} color="#C62F28" />
            <Text style={styles.aiLabelText}>Pi</Text>
          </View>
          {!answered ? (
            <TouchableOpacity onPress={onSkip} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.skipText}>Skip for now</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={styles.questionText}>{question.aiMessage}</Text>
      </LinearGradient>

      <View style={styles.optionsContainer}>
        {question.options.map((opt) => {
          const isSelected = selected === opt.value;
          const isOther = answered && !isSelected;

          return (
            <TouchableOpacity
              key={opt.value}
              onPress={() => handleAnswer(opt.value)}
              disabled={answered}
              style={[
                styles.option,
                {
                  backgroundColor: isSelected ? 'rgba(255,90,74,0.15)' : theme.card,
                  borderColor: isSelected ? palette.coral : (theme.borderSubtle ?? theme.border),
                  opacity: isOther ? 0.4 : 1,
                },
              ]}
              activeOpacity={0.75}
            >
              <Feather name={opt.icon as any} size={18} color={isSelected ? palette.coral : theme.textSecondary} />
              <Text style={[
                styles.optionLabel,
                { color: isSelected ? '#C62F28' : theme.text, fontWeight: isSelected ? '700' : '500' }
              ]}>
                {opt.label}
              </Text>
              {isSelected ? (
                <Feather name="check-circle" size={18} color={palette.coral} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {answered ? (
        <View style={styles.followUp}>
          <Feather name="check-circle" size={16} color={palette.coral} />
          <Text style={styles.followUpText}>
            {question.followUpMessage}
          </Text>
        </View>
      ) : null}

      {!answered ? (
        <Text style={styles.hint}>
          Swipe left to skip — Your answer improves your matches
        </Text>
      ) : null}
    </View></Wave2D3Shadow>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: WAVE2_D3.hairline,
    backgroundColor: theme.card,
  },
  gradientHeader: {
    padding: 20,
    paddingBottom: 24,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aiLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  aiLabelText: {
    color: '#C62F28',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  skipText: {
    color: '#111111',
    fontSize: 14,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  questionText: {
    color: '#111111',
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  optionsContainer: {
    padding: 16,
    gap: 10,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 2,
  },
  optionIcon: {
    width: 24,
    alignItems: 'center' as const,
  },
  optionLabel: {
    fontSize: 14,
    flex: 1,
  },
  followUp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  followUpText: {
    fontSize: 14,
    flex: 1,
    color: theme.textSecondary,
  },
  hint: {
    textAlign: 'center',
    fontSize: 14,
    paddingBottom: 14,
    paddingTop: 4,
    color: theme.textSecondary,
  },
});
