import React from 'react';
import { View, Text, ScrollView, StyleSheet, useWindowDimensions, Image as RNImage, Pressable, ActivityIndicator } from 'react-native';
import { D3AuthShell, D3B2, D3OutlineButton, D3PrimaryButton, FONT_DISPLAY, FONT_SANS, st, D3_PHOTOS } from '../d3/batch2Tokens';
import { WebBrandLogo } from '../WebBrandLogo';
import type { ImageSourcePropType } from 'react-native';
import { a11yState } from '../../utils/a11y';

export function Batch2OnboardingLayout({ children, after, heroImage = D3_PHOTOS.livingRoom, heroHeading, heroSubheading, testID }: {
  children: React.ReactNode;
  heroImage?: ImageSourcePropType;
  heroHeading?: string;
  heroSubheading?: string;
  testID?: string;
  after?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  if (heroHeading) {
    return <D3AuthShell heroImage={heroImage} heroHeading={heroHeading} heroSubheading={heroSubheading || ''} topRightLabel="" testID={testID}>{children}</D3AuthShell>;
  }
  const compact = width <= 340;
  return (
    <ScrollView style={st.screen} contentContainerStyle={[st.scrollContent, { paddingHorizontal: compact ? 12 : 16, paddingTop: compact ? 14 : 20, paddingBottom: 32 }]} keyboardShouldPersistTaps="handled" testID={testID}>
      <View style={st.narrowWrap}>
        <View style={st.brandTop}><View style={st.logoWrap}><WebBrandLogo height={28} /></View></View>
        <View style={[st.card, compact ? st.cardCompact : null]}>{children}</View>
        {after}
      </View>
    </ScrollView>
  );
}

export function Batch2Actions({ onBack, onContinue, backLabel = '← Back', continueLabel = 'Continue →', disabled, loading, backTestID, continueTestID }: {
  onBack: () => void;
  onContinue: () => void;
  backLabel?: string;
  continueLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  backTestID?: string;
  continueTestID?: string;
}) {
  const { width } = useWindowDimensions();
  const stacked = width <= 340;
  const off = !!disabled || !!loading;
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 10 }}>
      <View style={stacked ? undefined : { flex: 1 }}><D3OutlineButton title={backLabel} onPress={onBack} disabled={loading} testID={backTestID} /></View>
      <View style={stacked ? undefined : { flex: 1 }}>
        <Pressable onPress={off ? undefined : onContinue} disabled={off} accessibilityRole="button" {...a11yState({ disabled: off, busy: !!loading })}
          style={[st.btnPrimary, !!disabled && !loading ? st.btnDisabled : null]} testID={continueTestID}>
          {loading ? <ActivityIndicator size="small" color={D3B2.ink} /> :
            <Text style={[st.btnPrimaryText, FONT_SANS, !!disabled ? st.btnDisabledText : null]}>{continueLabel}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

export function Batch2Heading({ title, lead }: { title: string; lead?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[b2.title, FONT_DISPLAY]}>{title}</Text>
      {lead ? <Text style={[b2.lead, FONT_SANS]}>{lead}</Text> : null}
    </View>
  );
}

export function Batch2PhotoGrid({ photos, onPick, onRemove, addLabel, max, uploading, Img = RNImage, googlePhotoUrl }: {
  photos: string[];
  onPick: () => void;
  onRemove?: (url: string, index: number) => void;
  addLabel: string;
  max: number;
  uploading?: boolean;
  Img?: React.ComponentType<any>;
  /** Photo copied from the Google account photo; shown with a small "From Google" pill. */
  googlePhotoUrl?: string | null;
}) {
  const slots: Array<string | null> = [...photos];
  if (photos.length < max) slots.push(null);
  const rows: Array<Array<string | null>> = [];
  for (let i = 0; i < slots.length; i += 3) rows.push(slots.slice(i, i + 3));
  return (
    <View style={b2.grid}>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row', gap: 10 }}>
          {[0, 1, 2].map((ci) => {
            if (ci >= row.length) return <View key={ci} style={{ flex: 1 }} />;
            const url = row[ci];
            const i = ri * 3 + ci;
            if (url == null) {
              return (
                <Pressable key={ci} onPress={onPick} disabled={uploading} accessibilityRole="button" accessibilityLabel={addLabel === '+ Add' ? 'Add photo' : addLabel}
                  testID={uploading ? 'photo-uploading' : 'photo-add'} style={[b2.photo, { flex: 1, aspectRatio: 4 / 5 }]}>
                  {uploading ? <ActivityIndicator color={D3B2.ink} /> : <Text style={[b2.badgeText, { color: D3B2.ink2, fontWeight: '600' }]}>{addLabel}</Text>}
                </Pressable>
              );
            }
            return (
              <View key={url + ':' + i} style={[b2.photo, b2.filled, { flex: 1, aspectRatio: 4 / 5 }]}>
                <Img source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={'Photo ' + (i + 1)} />
                {i === 0 ? <View pointerEvents="none" style={b2.badge}><Text style={[b2.badgeText, FONT_SANS]}>Main</Text></View> : null}
                {googlePhotoUrl && url === googlePhotoUrl ? (
                  <View pointerEvents="none" style={b2.googlePill} testID="photo-from-google"><Text style={[b2.googlePillText, FONT_SANS]}>From Google</Text></View>
                ) : null}
                {onRemove ? (
                  <Pressable onPress={() => onRemove(url, i)} accessibilityRole="button" accessibilityLabel={'Remove photo ' + (i + 1)}
                    style={b2.removeHit}>
                    <View style={b2.remove}><Text style={{ color: D3B2.ink, fontWeight: '700', fontSize: 14 }}>✕</Text></View>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export const b2 = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '800', lineHeight: 32, letterSpacing: -0.52, color: D3B2.ink },
  lead: { fontSize: 15, lineHeight: 22, color: D3B2.ink2 },
  group: { gap: 8 },
  groupTitle: { fontSize: 15, fontWeight: '700', color: D3B2.ink },
  label: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  sub: { fontSize: 14, lineHeight: 20, color: D3B2.ink2 },
  field: { gap: 6 },
  input: { width: '100%', height: 48, borderRadius: 12, borderWidth: 1, borderColor: D3B2.lineInput, backgroundColor: D3B2.surface, color: D3B2.ink, fontSize: 16, paddingHorizontal: 14 },
  textarea: { width: '100%', height: 96, borderRadius: 12, borderWidth: 1, borderColor: D3B2.lineInput, backgroundColor: D3B2.surface, color: D3B2.ink, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, lineHeight: 23, textAlignVertical: 'top' },
  grid: { flexDirection: 'column', gap: 10 },
  photo: { borderRadius: 14, overflow: 'hidden', borderWidth: 1.5, borderStyle: 'dashed', borderColor: D3B2.lineInput, backgroundColor: '#F7F8FA', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  filled: { borderStyle: 'solid', borderColor: D3B2.line },
  badge: { position: 'absolute', bottom: 6, left: 6, backgroundColor: D3B2.coral, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeText: { color: D3B2.ink, fontSize: 14, fontWeight: '700' },
  removeHit: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  remove: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3B2.hairline, alignItems: 'center', justifyContent: 'center' },
  googlePill: { position: 'absolute', bottom: 6, right: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3B2.hairline, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  googlePillText: { color: D3B2.ink, fontSize: 11, fontWeight: '600' },
  error: { color: D3B2.link, fontSize: 14, fontWeight: '600' },
});
