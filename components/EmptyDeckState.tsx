/**
 * Shown when the roommate deck runs out. Three actions:
 *  (a) Widen filters (budget, area, move-in date)
 *  (b) Look again at people you passed on (passed ≥ 14 days ago, fewest passes first,
 *      never anyone blocked or reported)
 *  (c) Notify me when new people who fit join
 * The deck is never padded with below-threshold matches.
 * CTO-230: the roommate screens now loop back to people passed on automatically, so this
 * state only appears when nobody at all is eligible. Its copy does not claim the user
 * has "seen everyone" (they may not have been shown any cards).
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { a11yState } from '../utils/a11y';
import { useTheme } from '@/hooks/useTheme';
import type { ThemeColors } from '@/constants/theme';

export interface EmptyDeckStateProps {
  widenable: string[];
  recyclableCount: number;
  alertEnabled: boolean;
  busy?: 'widen' | 'look_again' | 'alert' | null;
  onWiden: () => void;
  onLookAgain: () => void;
  onToggleAlert: (enabled: boolean) => void;
  /** Mode the deck was in when it ran out (copy changes slightly). */
  mode?: 'normal' | 'widened' | 'look_again' | 'loop';
}

const WIDEN_LABEL: Record<string, string> = { budget: 'budget', area: 'area', city: 'area', move_in: 'move-in date' };

export function widenDescription(widenable: string[]): string {
  const parts = [...new Set(widenable.map((w) => WIDEN_LABEL[w] ?? w))];
  if (parts.length === 0) return 'Your filters are already as wide as they go.';
  return `Loosen your ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')} a little.`;
}

export function EmptyDeckState(props: EmptyDeckStateProps) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  const { widenable, recyclableCount, alertEnabled, busy } = props;
  const canWiden = widenable.length > 0 && props.mode !== 'widened';
  const canLookAgain = recyclableCount > 0 && props.mode !== 'look_again';
  return (
    <View style={s.wrap} testID="empty-deck-state" accessibilityRole="summary">
      <Text style={s.emoji} accessibilityElementsHidden>✨</Text>
      <Text style={s.title}>No roommates to show right now</Text>
      <Text style={s.sub}>
        There's nobody new who fits right now. Here's what you can do next:
      </Text>

      <ActionRow
        testID="empty-deck-widen"
        title="Widen your filters"
        body={canWiden ? widenDescription(widenable) : 'Your filters are already as wide as they go.'}
        cta={busy === 'widen' ? 'Widening…' : 'Widen filters'}
        disabled={!canWiden || !!busy}
        onPress={props.onWiden}
      />
      <ActionRow
        testID="empty-deck-look-again"
        title="Look again at people you passed on"
        body={canLookAgain
          ? `${recyclableCount} ${recyclableCount === 1 ? 'person' : 'people'} you passed on at least 2 weeks ago. People you blocked or reported never come back.`
          : 'Nobody yet. People you pass on can come back after 2 weeks.'}
        cta={busy === 'look_again' ? 'Loading…' : 'Look again'}
        disabled={!canLookAgain || !!busy}
        onPress={props.onLookAgain}
      />
      <ActionRow
        testID="empty-deck-alert"
        title="Tell me when new people join"
        body={alertEnabled
          ? 'On. We\u2019ll notify you (at most once a day) when someone new who fits your filters joins.'
          : 'Get a notification when someone new who fits your filters joins.'}
        cta={busy === 'alert' ? 'Saving…' : alertEnabled ? 'Turn off' : 'Notify me'}
        disabled={!!busy}
        active={alertEnabled}
        onPress={() => props.onToggleAlert(!alertEnabled)}
      />
    </View>
  );
}

function ActionRow(p: { testID: string; title: string; body: string; cta: string; disabled?: boolean; active?: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={s.row} testID={p.testID}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={s.rowTitle}>{p.title}</Text>
        <Text style={s.rowBody}>{p.body}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        {...a11yState({ disabled: !!p.disabled })}
        disabled={p.disabled}
        onPress={p.onPress}
        style={[s.btn, p.active ? s.btnActive : null, p.disabled ? s.btnDisabled : null]}
      >
        <Text style={[s.btnText, p.active ? s.btnTextActive : null, p.disabled ? s.btnTextDisabled : null]}>{p.cta}</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  // Own themed surface: the title/sub always sit on t.background, so contrast holds even when the host page
  // (e.g. a fixed-light web shell) differs from the app theme. text/background pairs are ≥4.5:1 in both palettes.
  wrap: { alignItems: 'stretch', padding: 24, maxWidth: 560, width: '100%', alignSelf: 'center', backgroundColor: t.background, borderRadius: 16 },
  emoji: { fontSize: 40, textAlign: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: t.text, textAlign: 'center', marginTop: 8 },
  sub: { fontSize: 14, color: t.textSecondary, textAlign: 'center', marginTop: 6, marginBottom: 18, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, marginBottom: 10 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: t.text },
  rowBody: { fontSize: 14, color: t.textSecondary, marginTop: 3, lineHeight: 18 },
  btn: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, backgroundColor: t.primary },
  btnActive: { backgroundColor: t.card, borderWidth: 1, borderColor: t.primary },
  btnDisabled: { backgroundColor: t.backgroundTertiary },
  // Disabled label: theme text on backgroundTertiary (was buttonText = dark ink on #3A3A3A in dark mode).
  btnTextDisabled: { color: t.text, opacity: 0.85 },
  btnText: { color: t.buttonText, fontWeight: '700', fontSize: 14 },
  btnTextActive: { color: t.primary },
});

export default EmptyDeckState;
