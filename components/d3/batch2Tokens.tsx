import React from 'react';
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  View,
  useWindowDimensions,
} from 'react-native';
import { WebBrandLogo } from '../WebBrandLogo';
export { D3_PHOTOS } from './batch2Photos';

/**
 * Designer D3 Batch 2 tokens — exact values from
 * /home/box/shared/roommateswipe/redesign-sweep-1231/batch-2/BATCH-2-SPEC.md
 */
export const D3B2 = {
  canvas: '#F2F3F5',
  surface: '#FFFFFF',
  ink: '#111111',
  ink2: '#4A4F55',
  coral: '#FF5A4A',
  link: '#C62F28',
  tint: '#FFF1EF',
  checkedTint: '#FFF5F4',
  line: 'rgba(17,17,17,0.08)',
  lineInput: '#CBD0D6',
  hairline: '#E4E6EB',
  borderChoice: '#D1D5DB',
  uncheckedBox: '#6B7280',
  disabledFill: '#E5E7EB',
  disabledInk: '#4B5563',
  switchOff: '#C9CDD3',
  switchOn: '#111111',
  placeholderBg: '#F7F8FA',
  placeholderBorder: '#9CA3AF',
  googleBorder: '#747775',
  googleInk: '#1F1F1F',
  appleBg: '#000000',
  appleInk: '#FFFFFF',
} as const;

export const FONT_DISPLAY: any = Platform.OS === 'web'
  ? { fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" }
  : {};

export const FONT_SANS: any = Platform.OS === 'web'
  ? { fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" }
  : {};

export function D3AuthShell({
  heroImage,
  heroHeading,
  heroSubheading,
  topRightLabel = 'NYC only · 18+',
  children,
  testID,
}: {
  heroImage: ImageSourcePropType;
  heroHeading: string;
  heroSubheading: string;
  topRightLabel?: string;
  children: React.ReactNode;
  testID?: string;
}) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const compact = width <= 340;
  const padX = desktop ? 48 : compact ? 12 : 16;
  const padTop = desktop ? 32 : compact ? 14 : 20;
  const padBottom = 32;

  const topBar = (
    <View style={st.brandTop}>
      <View style={st.logoWrap}>
        <WebBrandLogo height={28} />
      </View>
      {topRightLabel ? <Text style={[st.topBadge, FONT_SANS]}>{topRightLabel}</Text> : null}
    </View>
  );

  return (
    <ScrollView
      style={st.screen}
      contentContainerStyle={[
        st.scrollContent,
        { paddingHorizontal: padX, paddingTop: padTop, paddingBottom: padBottom },
      ]}
      keyboardShouldPersistTaps="handled"
      testID={testID}
    >
      {desktop ? (
        <View style={st.deskSplit}>
          <View style={st.deskHero}>
            <Image source={heroImage} style={st.deskHeroImg} resizeMode="cover" accessibilityLabel="NYC apartment living" />
            <View style={st.deskHeroOverlay}>
              <View style={st.heroPill}>
                <Text style={[st.heroPillText, FONT_SANS]}>NYC only · 18+</Text>
              </View>
              <Text style={[st.heroHeading, FONT_DISPLAY]}>{heroHeading}</Text>
              <Text style={[st.heroSub, FONT_SANS]}>{heroSubheading}</Text>
            </View>
          </View>
          <View style={st.deskRight}>
            {topBar}
            <View style={[st.card, st.cardDesk]}>{children}</View>
          </View>
        </View>
      ) : (
        <View style={st.narrowWrap}>
          {topBar}
          <View style={[st.card, compact ? st.cardCompact : null]}>{children}</View>
        </View>
      )}
    </ScrollView>
  );
}

export function D3OnboardingProgress({
  currentStep,
  totalSteps = 6,
  stepName,
  skippable = false,
  onSkip,
  testID = 'onboarding-progress',
}: {
  currentStep: number;
  totalSteps?: number;
  stepName: string;
  skippable?: boolean;
  onSkip?: () => void;
  testID?: string;
}) {
  const segs = Array.from({ length: totalSteps }, (_, i) => i + 1);
  return (
    <View style={st.progWrap} testID={testID}>
      <View style={st.rowBetween}>
        <Text style={[st.progLabel, FONT_SANS]}>
          Step {currentStep} of {totalSteps} · {stepName}
        </Text>
        {skippable && onSkip ? (
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel="Skip this step"
            hitSlop={8}
            style={st.skipBtn}
            testID="onboarding-skip"
          >
            <Text style={[st.linkText, FONT_SANS]}>Skip</Text>
          </Pressable>
        ) : (
          <Text style={[st.subText, FONT_SANS]}>{skippable ? 'Optional' : 'Required'}</Text>
        )}
      </View>
      <View style={st.progBar} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: totalSteps, now: currentStep }}>
        {segs.map((n) => (
          <View
            key={n}
            style={[
              st.progSeg,
              n < currentStep ? st.progDone : n === currentStep ? st.progCur : null,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

export function D3ChoiceCard({
  title,
  subtitle,
  selected,
  onPress,
  testID,
  disabled,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected, disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [
        st.choiceCard,
        selected ? st.choiceCardOn : null,
        pressed && !disabled ? { opacity: 0.92 } : null,
        disabled ? { opacity: 0.6 } : null,
      ]}
    >
      <Text style={[st.choiceTitle, FONT_SANS]}>{title}</Text>
      {subtitle ? <Text style={[st.choiceSub, FONT_SANS]}>{subtitle}</Text> : null}
    </Pressable>
  );
}

export function D3Chip({
  label,
  selected,
  onPress,
  testID,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [
        st.chip,
        selected ? st.chipOn : null,
        pressed && !disabled ? { opacity: 0.9 } : null,
        disabled ? { opacity: 0.55 } : null,
      ]}
    >
      <Text style={[st.chipText, FONT_SANS]}>{label}</Text>
    </Pressable>
  );
}

export function D3PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  loadingTitle,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  loadingTitle?: string;
  testID?: string;
}) {
  const off = !!disabled && !loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={!!disabled || !!loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      testID={testID}
      style={({ pressed }) => [
        st.btnPrimary,
        off ? st.btnDisabled : null,
        pressed && !disabled && !loading ? { opacity: 0.9 } : null,
      ]}
    >
      {loading ? (
        <View style={st.btnLoadRow}>
          <ActivityIndicator size="small" color={D3B2.ink} />
          {loadingTitle ? <Text style={[st.btnPrimaryText, FONT_SANS]}>{loadingTitle}</Text> : null}
        </View>
      ) : (
        <Text style={[st.btnPrimaryText, FONT_SANS, off ? st.btnDisabledText : null]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function D3OutlineButton({
  title,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!!disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [
        st.btnOutline,
        pressed && !disabled ? { opacity: 0.85 } : null,
        disabled ? { opacity: 0.5 } : null,
      ]}
    >
      <Text style={[st.btnOutlineText, FONT_SANS]}>{title}</Text>
    </Pressable>
  );
}

export function D3Input({
  error,
  multiline,
  style,
  ...rest
}: TextInputProps & { error?: boolean }) {
  return (
    <TextInput
      placeholderTextColor={D3B2.ink2}
      multiline={multiline}
      style={[
        st.input,
        multiline ? st.textarea : null,
        error ? st.inputError : null,
        style,
      ]}
      {...rest}
    />
  );
}

export function D3Switch({
  value,
  onValueChange,
  accessibilityLabel,
  testID,
  disabled,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  accessibilityLabel: string;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <View style={st.switchHit}>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: D3B2.switchOff, true: D3B2.switchOn }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={D3B2.switchOff}
        {...({ activeThumbColor: '#FFFFFF' } as any)}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      />
    </View>
  );
}

export function D3NoticeBanner({
  message,
  tone = 'tint',
  onDismiss,
  testID,
}: {
  message: string;
  tone?: 'tint' | 'neutral' | 'success';
  onDismiss?: () => void;
  testID?: string;
}) {
  const bg = tone === 'neutral' ? D3B2.canvas : tone === 'success' ? '#ECFDF5' : D3B2.tint;
  const border = tone === 'neutral' ? D3B2.line : tone === 'success' ? 'rgba(4,120,87,0.28)' : 'rgba(198,47,40,0.22)';
  return (
    <View accessibilityRole="alert" testID={testID} style={[st.notice, { backgroundColor: bg, borderColor: border }]}>
      <Text style={[st.noticeText, FONT_SANS]}>{message}</Text>
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notice"
          style={st.noticeDismiss}
          hitSlop={6}
        >
          <Text style={st.noticeDismissX}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: D3B2.canvas },
  scrollContent: { flexGrow: 1, alignItems: 'center' },
  narrowWrap: { width: '100%', maxWidth: 520, gap: 16 },
  brandTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  logoWrap: { height: 28, justifyContent: 'center', alignItems: 'flex-start' },
  topBadge: { fontSize: 14, fontWeight: '700', color: D3B2.ink },
  deskSplit: {
    width: '100%',
    maxWidth: 1440,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 40,
    minHeight: 780,
  },
  deskHero: {
    flex: 1,
    height: 760,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: D3B2.line,
    backgroundColor: D3B2.ink,
    position: 'relative',
  },
  deskHeroImg: { width: '100%', height: '100%' },
  deskHeroOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    padding: 36,
    backgroundColor: 'rgba(17,17,17,0.46)',
  },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  heroPillText: { fontSize: 14, fontWeight: '700', color: D3B2.ink },
  heroHeading: { fontSize: 32, fontWeight: '800', lineHeight: 38, color: '#FFFFFF', letterSpacing: -0.6 },
  heroSub: { fontSize: 16, lineHeight: 24, color: 'rgba(255,255,255,0.92)', marginTop: 10, maxWidth: 440 },
  deskRight: { width: 560, gap: 16 },
  card: {
    backgroundColor: D3B2.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: D3B2.line,
    paddingVertical: 22,
    paddingHorizontal: 20,
    gap: 16,
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(17,17,17,0.04)' } as any,
      ios: { shadowColor: '#111111', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 2 },
      default: {},
    }),
  },
  cardDesk: { paddingVertical: 26, paddingHorizontal: 26 },
  cardCompact: { paddingVertical: 18, paddingHorizontal: 14 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  progWrap: { gap: 8 },
  progLabel: { fontSize: 14, fontWeight: '700', color: D3B2.ink },
  skipBtn: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600', color: D3B2.link },
  subText: { fontSize: 14, color: D3B2.ink2 },
  progBar: { flexDirection: 'row', gap: 6 },
  progSeg: { flex: 1, height: 5, borderRadius: 999, backgroundColor: D3B2.disabledFill },
  progDone: { backgroundColor: D3B2.coral },
  progCur: { backgroundColor: D3B2.ink },
  choiceCard: {
    borderWidth: 1.5,
    borderColor: D3B2.borderChoice,
    borderRadius: 14,
    padding: 14,
    backgroundColor: D3B2.surface,
    gap: 4,
    minHeight: 48,
  },
  choiceCardOn: { borderWidth: 2, borderColor: D3B2.ink, backgroundColor: D3B2.tint },
  choiceTitle: { fontSize: 15, fontWeight: '700', color: D3B2.ink },
  choiceSub: { fontSize: 14, color: D3B2.ink2, lineHeight: 20 },
  chip: {
    minHeight: 42,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: D3B2.borderChoice,
    backgroundColor: D3B2.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: D3B2.tint, borderColor: D3B2.ink },
  chipText: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  btnPrimary: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: D3B2.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  btnDisabled: { backgroundColor: D3B2.disabledFill },
  btnLoadRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnPrimaryText: { fontSize: 16, fontWeight: '700', color: D3B2.ink },
  btnDisabledText: { color: D3B2.disabledInk },
  btnOutline: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: D3B2.ink,
    backgroundColor: D3B2.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOutlineText: { fontSize: 16, fontWeight: '600', color: D3B2.ink },
  input: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: D3B2.lineInput,
    backgroundColor: D3B2.surface,
    color: D3B2.ink,
    fontSize: 16,
    paddingHorizontal: 14,
  },
  textarea: { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' },
  inputError: { borderColor: D3B2.link, borderWidth: 1.5 },
  switchHit: { minHeight: 44, justifyContent: 'center' },
  notice: {
    borderWidth: 1,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 4,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, color: D3B2.ink, paddingVertical: 6 },
  noticeDismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  noticeDismissX: { fontSize: 18, fontWeight: '700', color: D3B2.ink },
});
