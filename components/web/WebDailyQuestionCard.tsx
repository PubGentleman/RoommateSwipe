/**
 * Web Daily Question card (Dec 28 2026): same data path as native components/DailyQuestionCard.tsx
 * (utils/aiService getDailyQuestion / answerDailyQuestion), styled for the D3 light web theme on mobile and desktop web.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { Feather } from '../VectorIcons';
import { getDailyQuestion, answerDailyQuestion } from '../../utils/aiService';
import { useAuth } from '../../contexts/AuthContext';
import { resolveAppRole } from '../../utils/roleAccess';
import type { DailyQuestion } from '../../types/models';

const CORAL = '#FF5A4A';

export function WebDailyQuestionCard({ onAnswered }: { onAnswered?: () => void }) {
  const { user } = useAuth() as any;
  const isRenter = !!user?.id && resolveAppRole(user) === 'renter';
  const [question, setQuestion] = useState<DailyQuestion | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isRenter) { setLoading(false); return; }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000));
        const q = await Promise.race([getDailyQuestion(), timeout]);
        if (cancelled) return;
        setQuestion(q);
        if (q?.selected_value) {
          setSelected(q.selected_value);
          setAnswered(true);
        }
      } catch {
        if (!cancelled) setQuestion(null);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [isRenter, user?.id]);

  async function handleAnswer(value: string) {
    if (answered || submitting || !question) return;
    setSelected(value);
    setSubmitting(true);
    setError(null);
    const success = await answerDailyQuestion(question.id, value);
    if (success) {
      setAnswered(true);
      onAnswered?.();
    } else {
      setSelected(null);
      setError('Could not save your answer. Please try again.');
    }
    setSubmitting(false);
  }

  if (!isRenter) return null;
  if (loading) {
    return (
      <View style={[st.card, st.loading]} testID="web-daily-question-loading">
        <ActivityIndicator color={CORAL} />
        <Text style={st.loadingText}>Loading today's question...</Text>
      </View>
    );
  }
  if (!question) return null;
  const options = Array.isArray(question.options) ? question.options : [];

  return (
    <View style={st.card} testID="web-daily-question-card">
      <View style={st.head}>
        <View style={st.headIcon}>
          <Feather name="zap" size={16} color={CORAL} />
        </View>
        <Text style={st.kicker}>QUESTION OF THE DAY</Text>
        {answered ? (
          <View style={{ marginLeft: 'auto' as any }}>
            <Feather name="check-circle" size={18} color="#16A34A" />
          </View>
        ) : null}
      </View>
      <Text style={st.question}>{question.question_text}</Text>
      <View style={st.options}>
        {options.map((option) => {
          const isSelected = selected === option.value;
          const isOther = answered && selected !== option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => handleAnswer(option.value)}
              disabled={answered || submitting}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected, disabled: answered }}
              testID={`web-daily-question-option-${option.value}`}
              style={[st.option, isSelected ? st.optionSelected : null, isOther ? { opacity: 0.5 } : null]}
            >
              <Feather name="circle" size={16} color={isSelected ? CORAL : '#6B7280'} />
              <Text style={[st.optionText, isSelected ? { color: CORAL, fontWeight: '700' } : null]}>{option.label}</Text>
              {isSelected ? <Feather name="check-circle" size={18} color={CORAL} /> : null}
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={st.error}>{error}</Text> : null}
      {answered ? <Text style={st.saved}>Answer saved — your matches just got smarter</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    width: '100%' as any,
    maxWidth: 720,
    alignSelf: 'center',
  },
  loading: { alignItems: 'center' },
  loadingText: { color: '#4A4F55', marginTop: 8, fontSize: 13 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  headIcon: { backgroundColor: '#FFE9E6', borderRadius: 8, padding: 6 },
  kicker: { color: CORAL, fontWeight: '700', fontSize: 12, letterSpacing: 0.5 },
  question: { fontSize: 17, fontWeight: '600', color: '#111111', lineHeight: 24, marginBottom: 14 },
  options: { gap: 10 },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: '#F2F3F5',
    borderRadius: 12, borderWidth: 1.5, borderColor: '#F2F3F5', minHeight: 44,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  optionSelected: { backgroundColor: '#FFE9E6', borderColor: CORAL },
  optionText: { flex: 1, fontSize: 14, fontWeight: '500', color: '#111111' },
  error: { color: '#B42318', fontSize: 13, marginTop: 10, textAlign: 'center' },
  saved: { color: '#4A4F55', fontSize: 12, textAlign: 'center', marginTop: 12 },
});

export default WebDailyQuestionCard;
