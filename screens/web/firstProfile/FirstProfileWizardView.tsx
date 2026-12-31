import { Batch2OnboardingLayout, Batch2Actions, Batch2Heading, Batch2PhotoGrid, b2 } from '../../../components/onboarding/Batch2Layout';
import { D3_PHOTOS, D3Chip, FONT_SANS } from '../../../components/d3/batch2Tokens';
import { useGenderNonbinaryFlag } from '../../../hooks/useGenderNonbinaryFlag';
import { WAVE2_D3 } from '../../../theme/wave2D3';
import { D3B2, D3OnboardingProgress } from '../../../components/d3/batch2Tokens';
import React from 'react';
import { View, Text, Pressable, TextInput, ScrollView, ActivityIndicator, StyleSheet, Image as RNImage } from 'react-native';
import { C, R } from '../_shell';
import { a11yState } from '../../../utils/a11y';
import { GENDER_FIELD, getGenderFieldOptions, nextGenderValue, type GenderFieldValue } from '../../../constants/genderFieldCopy';
import { ProfilePreviewCard } from '../../../components/web/ProfilePreviewCard';
import { WebBrandLogo } from '../../../components/WebBrandLogo';
import { TransitInputs, useCommuteDraft } from '../../../components/TransitInputs';
import {
  WIZARD_STEPS, PAYOFF_INDEX, MAX_PROFILE_PHOTOS, MAX_AREAS, BIO_MAX_CHARS, NAME_PART_MAX_CHARS, BIO_STARTERS,
  areasByBorough, toggleArea, applyBioStarter, canContinue, continueHint, requiredProgress, withNameParts, type WizardDraft,
} from '../../../utils/firstProfileWizard';
import { nameFieldErrors } from '../../../utils/signupValidation';

/**
 * Presentational first-time profile wizard (web). All data loading/saving lives in WebFirstProfileWizardScreen; this file only renders,
 * so it can be unit tested and statically previewed without Supabase. One question per screen, big tap targets, live card, real progress.
 */
export interface FirstProfileWizardViewProps {
  index: number;
  draft: WizardDraft;
  onChange: (patch: Partial<WizardDraft>) => void;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  saving: boolean;
  error: string | null;
  milestone: string | null;
  photo: { uploading: boolean; onPick: () => void; onRemove: (url: string) => void; googlePhoto: string | null; onUseGoogle: () => void; googleImportedUrl?: string | null };
  payoff: { headline: string; detail: string; onExplore: () => void; onBoost: () => void; finishing: 'explore' | 'boost' | null; boostLabel: string };
  Img?: React.ComponentType<any>;
  width: number;
  reduceMotion?: boolean;
  /** Which name boxes the person has left (blur), so empty-box errors show inline only after they tried. */
  nameTouched?: { first: boolean; last: boolean };
  onNameBlur?: (which: 'first' | 'last') => void;
  /** Train lines + commute (optional step). Commute draft is the same hook the questionnaire uses. */
  transit?: { lines: string[]; onLines: (next: string[]) => void; draft: ReturnType<typeof useCommuteDraft> };
  /** Step ids skipped because they were already collected (e.g. 'name' from signup), for accurate Question X of Y numbering. */
  hiddenStepIds?: readonly string[];
}

/** Designer ruling (Dec 31 2026): step 2 gender chips. Values are the existing users.gender values. */
export const STEP2_GENDERS: ReadonlyArray<{ k: string; label: string }> = [
  { k: 'woman', label: 'Woman' },
  { k: 'man', label: 'Man' },
  { k: 'nonbinary', label: 'Non-binary' },
  { k: 'self_describe', label: 'Self-describe' },
  { k: 'prefer_not_to_say', label: 'Prefer not to say' },
];

const enter = (reduce?: boolean): any => (reduce ? {} : {
  animationKeyframes: [{ from: { opacity: 0, transform: [{ translateY: 10 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } }],
  animationDuration: '240ms', animationTimingFunction: 'ease-out',
});
const ease = (reduce?: boolean): any => (reduce ? {} : { transitionProperty: 'background-color, border-color, transform, width', transitionDuration: '160ms' });

export function FirstProfileWizardView(p: FirstProfileWizardViewProps) {
  const photos = p.draft.photos;
  const Img = p.Img ?? RNImage;
  const canAdd = photos.length < MAX_PROFILE_PHOTOS;
  const busy = p.saving || p.payoff.finishing != null;
  const photoOk = canContinue('photo', p.draft);
  const nonbinaryEnabled = useGenderNonbinaryFlag();
  return (
    <Batch2OnboardingLayout heroImage={D3_PHOTOS.livingRoom} heroHeading="Make a strong first impression."
      heroSubheading="Save and resume anytime — every step is saved as soon as you tap Continue." testID="first-profile-wizard">
      <D3OnboardingProgress currentStep={2} totalSteps={6} stepName="Photos & basics" skippable={false} testID="batch2-step2-progress" />
      <Batch2Heading title="Add your photos" lead="Add at least 2 clear photos of yourself. Your progress saves automatically." />
      <View style={b2.field}>
        <Batch2PhotoGrid photos={photos} onPick={p.photo.onPick} onRemove={p.photo.onRemove} addLabel="+ Add photo"
          max={MAX_PROFILE_PHOTOS} uploading={p.photo.uploading} Img={Img} googlePhotoUrl={p.photo.googleImportedUrl} />
        {p.photo.googlePhoto && !photos.includes(p.photo.googlePhoto) && canAdd ? (
          <Pressable onPress={p.photo.onUseGoogle} disabled={p.photo.uploading} accessibilityRole="button" testID="photo-use-google" style={s.googleBtn}>
            <Img source={{ uri: p.photo.googlePhoto }} style={{ width: 36, height: 36, borderRadius: 18 }} />
            <Text style={{ fontSize: 14, color: D3B2.ink, fontWeight: '700' }}>Use my Google photo</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={b2.field} testID="step2-gender">
        <Text style={[b2.label, FONT_SANS]}>Gender (optional)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {STEP2_GENDERS.filter((g) => nonbinaryEnabled || g.k !== 'nonbinary').map((g) => (
            <D3Chip key={g.k} label={g.label} selected={p.draft.gender === g.k} disabled={busy} testID={'step2-gender-' + g.k}
              onPress={() => p.onChange({ gender: (p.draft.gender === g.k ? undefined : g.k) as WizardDraft['gender'] })} />
          ))}
        </View>
        {p.draft.gender === 'self_describe' ? (
          <TextInput value={p.draft.genderSelfDescription || ''} onChangeText={(v) => p.onChange({ genderSelfDescription: v.slice(0, 60) })}
            placeholder="How you describe your gender" placeholderTextColor={D3B2.ink2} accessibilityLabel="How you describe your gender"
            testID="step2-gender-self-describe" style={[b2.input, FONT_SANS]} />
        ) : null}
        <Text style={[{ fontSize: 14, lineHeight: 20, color: '#4B5563' }, FONT_SANS]} testID="step2-gender-help">Live-in hosts can see this. Other hosts can't.</Text>
      </View>
      <View style={b2.field}>
        <Text style={[b2.label, FONT_SANS]}>Short bio (optional)</Text>
        <TextInput value={p.draft.bio}
          onChangeText={(v) => p.onChange({ bio: v.length <= 300 || v.length < p.draft.bio.length ? v : v.slice(0, 300) })}
          multiline accessibilityLabel="Short bio" testID="bio-input" style={[b2.textarea, FONT_SANS]} />
        <Text style={[b2.sub, FONT_SANS]}>{p.draft.bio.length} / 300 characters · Skippable</Text>
      </View>
      {p.error ? <Text style={[b2.error, FONT_SANS]} accessibilityRole="alert" testID="wizard-error">{p.error}</Text> : null}
      <Batch2Actions onBack={p.onBack} onContinue={p.onNext} disabled={!photoOk || p.photo.uploading} loading={busy}
        backTestID="wizard-back" continueTestID="wizard-continue" />
    </Batch2OnboardingLayout>
  );
}

function LegacyFirstProfileWizardView(p: FirstProfileWizardViewProps) {
  const wide = p.width >= 900;
  const onPayoff = p.index >= PAYOFF_INDEX;
  const step = onPayoff ? null : WIZARD_STEPS[p.index];
  const prog = requiredProgress(p.draft);
  const ok = step ? canContinue(step.id, p.draft) : true;
  const hint = step ? continueHint(step.id, p.draft) : null;
  const highlight = step && step.id !== 'gender' && step.id !== 'transit' ? step.id : null;

  const preview = (
    <ProfilePreviewCard photo={p.draft.photos[0]} fullName={p.draft.fullName} bio={p.draft.bio} areas={p.draft.areas}
      highlight={highlight as any} Img={p.Img} compact={!wide && !onPayoff} />
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ flexGrow: 1 }} testID="first-profile-wizard">
      <View style={[s.page, wide && { paddingTop: 48 }]}>
        <View style={{ marginBottom: 16 }} testID="wizard-brand"><WebBrandLogo height={32} /></View>
        <View style={{ marginBottom: 14 }}>
          <D3OnboardingProgress currentStep={2} totalSteps={6} stepName="Photos & basics" skippable={false} testID="batch2-step2-progress" />
        </View>
        {!wide ? <View style={{ marginBottom: 16 }}>{preview}</View> : null}
        <View style={[s.row, !wide && { flexDirection: 'column' }]}>
          <View style={[s.main, wide && { maxWidth: 560 }]}>
            {p.milestone ? (
              <View style={[s.milestone, enter(p.reduceMotion)]} testID="wizard-milestone" accessibilityLiveRegion="polite"><Text style={s.milestoneText}>✨ {p.milestone}</Text></View>
            ) : null}
            <View key={onPayoff ? 'payoff' : step!.id} style={[s.card, enter(p.reduceMotion)]}>
              {onPayoff ? (
                <Payoff {...p.payoff} />
              ) : (
                <>
                  <Text style={s.kicker}>{(() => {
                    const hidden = new Set(p.hiddenStepIds || []);
                    const visible = WIZARD_STEPS.filter((st) => !hidden.has(st.id));
                    const pos = Math.max(0, visible.findIndex((st) => st.id === step!.id));
                    return step!.required ? `Question ${pos + 1} of ${visible.length}` : `Question ${pos + 1} of ${visible.length} · optional`;
                  })()}</Text>
                  <Text style={s.title} accessibilityRole="header">{step!.id === 'gender' ? GENDER_FIELD.label : step!.id === 'photo' ? 'Add your photos' : step!.title}</Text>
                  <Text style={s.subtitle}>{step!.id === 'gender' ? GENDER_FIELD.help : step!.id === 'photo' ? 'Add at least 2 clear photos of yourself. Your progress saves automatically.' : step!.subtitle}</Text>
                  <View style={{ marginTop: 20 }}>
                    {step!.id === 'photo' ? (
                      <View style={{ gap: 18 }}>
                        <PhotoStep {...p} />
                        <View style={{ gap: 8 }}>
                          <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>Short bio (optional)</Text>
                          <TextInput value={p.draft.bio} onChangeText={(v) => p.onChange({ bio: v.slice(0, BIO_MAX_CHARS) })} multiline
                            placeholder="A couple of sentences about how you live." placeholderTextColor={C.ink4}
                            accessibilityLabel="Short bio" testID="bio-input"
                            style={[s.input, { minHeight: 110, textAlignVertical: 'top', paddingTop: 12, lineHeight: 21 }]} />
                          <Text style={{ fontSize: 14, color: C.ink3 }}>{p.draft.bio.length} / {BIO_MAX_CHARS} characters · Skippable</Text>
                        </View>
                      </View>
                    ) : null}
                    {step!.id === 'name' ? <NameStep {...p} /> : null}
                    {step!.id === 'gender' ? <GenderStep {...p} /> : null}
                    {null}
                    {step!.id === 'areas' ? <AreasStep {...p} /> : null}
                    {step!.id === 'transit' ? <TransitStep {...p} /> : null}
                  </View>
                  {p.error ? <Text style={s.error} accessibilityRole="alert" testID="wizard-error">{p.error}</Text> : null}
                  <View style={s.footer}>
                    {p.index > 0 ? (
                      <Pressable onPress={p.onBack} disabled={p.saving} accessibilityRole="button" testID="wizard-back" style={[s.btn, s.btnGhost]}>
                        <Text style={s.btnGhostText}>← Back</Text>
                      </Pressable>
                    ) : <View />}
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                      {step!.id === 'gender' && !p.draft.gender ? (
                        <Pressable onPress={p.onSkip} disabled={p.saving} accessibilityRole="button" testID="wizard-skip" style={[s.btn, s.btnGhost]}>
                          <Text style={s.btnGhostText}>Skip</Text>
                        </Pressable>
                      ) : null}
                      {step!.id === 'transit' ? (
                        <Pressable onPress={p.onSkip} disabled={p.saving} accessibilityRole="button" testID="wizard-skip-transit" style={[s.btn, s.btnGhost]}>
                          <Text style={s.btnGhostText}>I'm not sure yet</Text>
                        </Pressable>
                      ) : null}
                      {!(step!.id === 'gender' && !p.draft.gender) ? (
                        <Pressable onPress={ok && !p.saving ? p.onNext : undefined} disabled={!ok || p.saving} accessibilityRole="button" testID="wizard-continue"
                          {...a11yState({ disabled: !ok || p.saving, busy: p.saving })}
                          style={[s.btn, s.btnPrimary, (!ok || p.saving) && { opacity: 0.45 }, ease(p.reduceMotion)]}>
                          {p.saving ? <ActivityIndicator color={C.onPrimary} /> : <Text style={s.btnPrimaryText}>{p.index === WIZARD_STEPS.length - 1 ? 'Finish' : 'Continue'} →</Text>}
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  {hint ? <Text style={s.hint} testID="wizard-hint">{hint}</Text> : null}
                </>
              )}
            </View>
          </View>
          {wide ? (
            <View style={s.side}>
              <Text style={s.sideLabel}>{onPayoff ? 'YOUR CARD' : 'LIVE PREVIEW'}</Text>
              {preview}
              {!onPayoff ? <Text style={s.sideNote}>This is how your card looks to other renters. It fills in as you answer.</Text> : null}
            </View>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

function Progress({ done, total, pct, reduce, onPayoff }: { done: number; total: number; pct: number; reduce?: boolean; onPayoff: boolean }) {
  return (
    <View style={{ marginBottom: 20 }} accessibilityRole="progressbar" accessibilityLabel={`Profile ${pct}% ready`}
      accessibilityValue={{ min: 0, max: 100, now: pct }} testID="wizard-progress">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>{onPayoff && done === total ? 'Profile ready 🎉' : `Profile ${pct}% ready`}</Text>
        <Text style={{ fontSize: 14, color: C.ink3 }}>{done} of {total} must-haves</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: total }).map((_, i) => (
          <View key={i} style={[{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i < done ? C.primary : C.bg3 }, ease(reduce)]} />
        ))}
      </View>
    </View>
  );
}

function Chip({ label, selected, onPress, testID, disabled }: { label: string; selected: boolean; onPress: () => void; testID?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="checkbox" {...a11yState({ checked: selected, selected, disabled: !!disabled })}
      style={({ hovered }: any) => [s.chip, selected && s.chipOn, hovered && !selected && { borderColor: C.ink4 }, disabled && !selected && { opacity: 0.45 }, ease()]}>
      <Text style={[s.chipText, selected && s.chipTextOn]}>{selected ? '✓ ' : ''}{label}</Text>
    </Pressable>
  );
}

function PhotoStep(p: FirstProfileWizardViewProps) {
  const { photos } = p.draft;
  const Img = p.Img ?? RNImage;
  const canAdd = photos.length < MAX_PROFILE_PHOTOS;
  const googleAlready = !!p.photo.googlePhoto && photos.includes(p.photo.googlePhoto);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {photos.map((url, i) => (
          <View key={url} style={s.tile}>
            <Img source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            {i === 0 ? <View style={s.mainBadge}><Text style={s.mainBadgeText}>Main</Text></View> : null}
            <Pressable onPress={() => p.photo.onRemove(url)} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} style={s.removeBtn}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>✕</Text>
            </Pressable>
          </View>
        ))}
        {canAdd ? (
          <Pressable onPress={p.photo.onPick} disabled={p.photo.uploading} accessibilityRole="button" testID="photo-add"
            style={({ hovered }: any) => [s.tile, s.tileAdd, hovered && { borderColor: C.primary }]}>
            {p.photo.uploading ? <ActivityIndicator color={C.primary} /> : (
              <>
                <Text style={{ fontSize: 28, color: C.ink3 }}>＋</Text>
                <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '700', marginTop: 4 }}>{photos.length ? 'Add another' : 'Upload a photo'}</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
      {p.photo.googlePhoto && !googleAlready && canAdd ? (
        <Pressable onPress={p.photo.onUseGoogle} disabled={p.photo.uploading} accessibilityRole="button" testID="photo-use-google" style={s.googleBtn}>
          <Img source={{ uri: p.photo.googlePhoto }} style={{ width: 36, height: 36, borderRadius: 18 }} />
          <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Use my Google photo</Text>
        </Pressable>
      ) : null}
      <Text style={{ fontSize: 14, color: C.ink3 }}>{photos.length}/{MAX_PROFILE_PHOTOS} photos · JPEG, PNG, WebP or HEIC, under 10 MB</Text>
    </View>
  );
}

function NameStep(p: FirstProfileWizardViewProps) {
  // Separate required first / last boxes (Errol, Dec 7 2026). Inline errors appear once the person has typed in a box and left it empty.
  const errors = nameFieldErrors(p.draft.firstName, p.draft.lastName);
  const showFirst = p.nameTouched?.first && !!errors.firstName;
  const showLast = p.nameTouched?.last && !!errors.lastName;
  const edit = (patch: { firstName?: string; lastName?: string }) => { const n = withNameParts(p.draft, patch); p.onChange({ firstName: n.firstName, lastName: n.lastName, fullName: n.fullName }); };
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.nameRow, p.width < 560 && { flexDirection: 'column' }]}>
        <View style={s.nameCol}>
          <Text style={s.nameLabel}>First name</Text>
          <TextInput value={p.draft.firstName} onChangeText={(v) => edit({ firstName: v.slice(0, NAME_PART_MAX_CHARS) })} onBlur={() => p.onNameBlur?.('first')}
            placeholder="First name" placeholderTextColor={C.ink4} accessibilityLabel="First name" autoComplete="given-name" testID="first-name-input"
            maxLength={NAME_PART_MAX_CHARS} aria-invalid={!!showFirst}
            style={[s.input, { fontSize: 20, fontWeight: '700' }, showFirst ? s.inputError : null]} />
          {showFirst ? <Text style={s.fieldError} accessibilityRole="alert" testID="first-name-error">{errors.firstName}</Text> : null}
        </View>
        <View style={s.nameCol}>
          <Text style={s.nameLabel}>Last name</Text>
          <TextInput value={p.draft.lastName} onChangeText={(v) => edit({ lastName: v.slice(0, NAME_PART_MAX_CHARS) })} onBlur={() => p.onNameBlur?.('last')}
            placeholder="Last name" placeholderTextColor={C.ink4} accessibilityLabel="Last name" autoComplete="family-name" testID="last-name-input"
            maxLength={NAME_PART_MAX_CHARS} aria-invalid={!!showLast}
            onSubmitEditing={() => { if (canContinue('name', p.draft)) p.onNext(); }}
            style={[s.input, { fontSize: 20, fontWeight: '700' }, showLast ? s.inputError : null]} />
          {showLast ? <Text style={s.fieldError} accessibilityRole="alert" testID="last-name-error">{errors.lastName}</Text> : null}
        </View>
      </View>
      <Text style={{ fontSize: 14, color: C.ink3 }}>Your card shows your first name.</Text>
    </View>
  );
}

function GenderStep(p: FirstProfileWizardViewProps) {
  const nonbinaryEnabled = useGenderNonbinaryFlag();
  return (
    <View style={{ gap: 10 }}>
      {getGenderFieldOptions(nonbinaryEnabled).map((o) => {
        const on = p.draft.gender === o.value;
        return (
          <Pressable key={o.value} testID={`gender-${o.value}`} accessibilityRole="radio" {...a11yState({ checked: on, selected: on })}
            onPress={() => p.onChange({ gender: nextGenderValue(p.draft.gender, o.value as GenderFieldValue) })}
            style={({ hovered }: any) => [s.bigOption, on && s.bigOptionOn, hovered && !on && { borderColor: C.ink4 }, ease(p.reduceMotion)]}>
            <Text style={[s.bigOptionText, on && { color: C.primaryText }]}>{o.label}</Text>
            <Text style={{ fontSize: 18, color: on ? '#C62F28' : C.ink4 }}>{on ? '●' : '○'}</Text>
          </Pressable>
        );
      })}
      {p.draft.gender ? <Text style={{ fontSize: 14, color: C.ink3 }}>Tap your choice again to clear it.</Text> : null}
    </View>
  );
}

function BioStep(p: FirstProfileWizardViewProps) {
  const n = p.draft.bio.trim().length;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {BIO_STARTERS.map((b) => (
          <Pressable key={b.label} onPress={() => p.onChange({ bio: applyBioStarter(p.draft.bio, b.text) })} accessibilityRole="button" testID={`bio-starter-${b.label}`}
            style={({ hovered }: any) => [s.chip, hovered && { borderColor: C.primary }]}>
            <Text style={s.chipText}>＋ {b.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={p.draft.bio} onChangeText={(v) => p.onChange({ bio: v.slice(0, BIO_MAX_CHARS) })} multiline numberOfLines={5}
        placeholder="e.g. Grad student, early riser, I keep the kitchen spotless and love a movie night." placeholderTextColor={C.ink4}
        accessibilityLabel="About you" testID="bio-input" style={[s.input, { minHeight: 130, textAlignVertical: 'top', paddingTop: 12, lineHeight: 21 }]} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: n >= 20 ? '#15803D' : C.ink3 }}>{n >= 20 ? '✓ Looks great' : `${20 - n} more to go`}</Text>
        <Text style={{ fontSize: 14, color: C.ink3 }}>{p.draft.bio.length}/{BIO_MAX_CHARS}</Text>
      </View>
    </View>
  );
}

function AreasStep(p: FirstProfileWizardViewProps) {
  const full = p.draft.areas.length >= MAX_AREAS;
  return (
    <View style={{ gap: 16 }}>
      {areasByBorough().map((g) => (
        <View key={g.borough} style={{ gap: 8 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink3, letterSpacing: 0.6 }}>{g.borough.toUpperCase()}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {g.areas.map((a) => {
              const on = p.draft.areas.includes(a.label);
              return <Chip key={a.id} label={a.label} selected={on} disabled={full && !on} testID={`area-${a.id}`}
                onPress={() => p.onChange({ areas: toggleArea(p.draft.areas, a.label) })} />;
            })}
          </View>
        </View>
      ))}
      <Text style={{ fontSize: 14, color: full ? '#B45309' : C.ink3 }} testID="areas-count">{p.draft.areas.length}/{MAX_AREAS} picked{full ? ' · tap one to swap it out' : ''}</Text>
    </View>
  );
}

function TransitStep(p: FirstProfileWizardViewProps) {
  if (!p.transit) return null;
  return (
    <View style={{ gap: 12 }} testID="transit-step">
      <TransitInputs
        lines={p.transit.lines}
        onLines={p.transit.onLines}
        draft={p.transit.draft}
        theme={{ ink: C.ink, ink2: C.ink2, line: C.line, primary: C.primary, primaryLight: C.primaryLight, bg: C.bg }}
      />
    </View>
  );
}


function Payoff(p: FirstProfileWizardViewProps['payoff']) {
  return (
    <View style={{ gap: 14 }} testID="wizard-payoff">
      <Text style={{ fontSize: 40 }}>🎉</Text>
      <Text style={s.title} accessibilityRole="header">{p.headline}</Text>
      <Text style={[s.subtitle, { fontSize: 15 }]} testID="payoff-detail">{p.detail}</Text>
      <View style={{ gap: 10, marginTop: 8 }}>
        <Pressable onPress={p.finishing ? undefined : p.onBoost} disabled={!!p.finishing} accessibilityRole="button" testID="payoff-boost" style={[s.btn, s.btnPrimary, { alignSelf: 'stretch' }]}>
          {p.finishing === 'boost' ? <ActivityIndicator color={C.onPrimary} /> : <Text style={s.btnPrimaryText}>{p.boostLabel} →</Text>}
        </Pressable>
        <Text style={{ fontSize: 14, color: C.ink3, textAlign: 'center' }}>About 2 minutes. Room preferences, schedule and house habits make your matches better. Skip any question.</Text>
        <Pressable onPress={p.finishing ? undefined : p.onExplore} disabled={!!p.finishing} accessibilityRole="button" testID="payoff-explore" style={[s.btn, s.btnOutline, { alignSelf: 'stretch' }]}>
          {p.finishing === 'explore' ? <ActivityIndicator color={C.primary} /> : <Text style={s.btnOutlineText}>Start exploring</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 1000, alignSelf: 'center', padding: 20, paddingBottom: 60 },
  row: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  main: { flex: 1, width: '100%' },
  side: { width: 320, gap: 12, position: 'sticky', top: 24 } as any,
  sideLabel: { fontSize: 14, fontWeight: '800', color: C.ink3, letterSpacing: 1.2 },
  sideNote: { fontSize: 14, color: C.ink3, lineHeight: 20 },
  card: { backgroundColor: C.bg, borderRadius: R.xl, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', padding: 28, boxShadow: C.shadowMd } as any,
  kicker: { fontSize: 14, fontWeight: '800', color: C.primaryText, letterSpacing: 0.4, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -0.5, lineHeight: 34 },
  subtitle: { fontSize: 14, color: C.ink3, lineHeight: 20, marginTop: 6 },
  milestone: { alignSelf: 'flex-start', marginBottom: 12, paddingHorizontal: 14, paddingVertical: 8, borderRadius: R.full, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' },
  milestoneText: { fontSize: 14, fontWeight: '700', color: '#065F46' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 28 },
  hint: { fontSize: 14, color: C.ink3, textAlign: 'right', marginTop: 8 },
  error: { fontSize: 14, color: C.error, marginTop: 14 },
  btn: { minHeight: 48, paddingHorizontal: 22, borderRadius: R.full, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', cursor: 'pointer' } as any,
  btnPrimary: { backgroundColor: C.primary, borderColor: C.primary },
  btnPrimaryText: { color: C.onPrimary, fontSize: 15, fontWeight: '800' },
  btnOutline: { backgroundColor: C.bg, borderColor: C.line },
  btnOutlineText: { color: C.ink, fontSize: 15, fontWeight: '700' },
  btnGhost: { backgroundColor: 'transparent', paddingHorizontal: 12 },
  btnGhostText: { color: C.ink2, fontSize: 15, fontWeight: '700' },
  nameRow: { flexDirection: 'row', gap: 12 },
  nameCol: { flex: 1, minWidth: 0, gap: 6 },
  nameLabel: { fontSize: 14, fontWeight: '700', color: C.ink2 },
  inputError: { borderColor: '#DC2626' },
  fieldError: { fontSize: 14, color: '#B91C1C' },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 16, color: C.ink, outlineStyle: 'none' } as any,
  chip: { paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center', borderRadius: R.full, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, cursor: 'pointer' } as any,
  chipOn: { borderColor: C.primary, backgroundColor: C.primaryLight, transform: [{ scale: 1.03 }] },
  chipText: { fontSize: 14, fontWeight: '600', color: C.ink },
  chipTextOn: { color: C.primaryText, fontWeight: '800' },
  bigOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 60, paddingHorizontal: 18, borderRadius: R.lg, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.bg, cursor: 'pointer' } as any,
  bigOptionOn: { borderColor: C.primary, backgroundColor: C.primaryLight },
  bigOptionText: { fontSize: 17, fontWeight: '700', color: C.ink },
  tile: { width: 132, height: 160, borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.bg3, position: 'relative' } as any,
  tileAdd: { borderWidth: 2, borderStyle: 'dashed', borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, cursor: 'pointer' } as any,
  mainBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: C.primary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  mainBadgeText: { color: C.onPrimary, fontSize: 14, fontWeight: '800' },
  removeBtn: { position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  googleBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', paddingVertical: 8, paddingLeft: 8, paddingRight: 16, borderRadius: R.full, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, cursor: 'pointer' } as any,
});

export default FirstProfileWizardView;
