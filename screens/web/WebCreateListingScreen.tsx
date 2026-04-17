import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const STEPS = ['Basics', 'Details', 'Location', 'Amenities', 'Photos', 'Availability', 'Review'];

const AMENITIES = [
  'In-unit laundry', 'Dishwasher', 'AC', 'Gym', 'Elevator', 'Parking',
  'Pet-friendly', 'Rooftop', 'Doorman', 'Hardwood floors', 'Balcony', 'Pool',
];

export default function WebCreateListingScreen() {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [propType, setPropType] = useState<'apartment' | 'condo' | 'house' | 'townhouse'>('apartment');
  const [roomType, setRoomType] = useState<'entire' | 'private' | 'shared'>('entire');
  const [picked, setPicked] = useState<string[]>(['In-unit laundry', 'Dishwasher']);

  const togglePick = (a: string) => setPicked((p) => p.includes(a) ? p.filter((x) => x !== a) : [...p, a]);

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.headerRow}>
        <View>
          <H2>Create new listing</H2>
          <Sub>Step {step + 1} of {STEPS.length} · {STEPS[step]}</Sub>
        </View>
        <Button label="Save draft" variant="outline" />
      </View>

      <View style={s.stepperRow}>
        {STEPS.map((label, i) => (
          <View key={label} style={s.stepItem}>
            <View style={[s.stepDot, i <= step && { backgroundColor: C.primary, borderColor: C.primary }]}>
              {i < step ? <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✓</Text> : (
                <Text style={{ color: i === step ? '#fff' : C.ink4, fontSize: 12, fontWeight: '700' }}>{i + 1}</Text>
              )}
            </View>
            <Text style={[s.stepLabel, i === step && { color: C.ink, fontWeight: '700' }]}>{label}</Text>
            {i < STEPS.length - 1 ? <View style={[s.stepLine, i < step && { backgroundColor: C.primary }]} /> : null}
          </View>
        ))}
      </View>

      <View style={s.bodyRow}>
        <Card style={{ flex: 1 }}>
          {step === 0 ? (
            <View style={{ gap: 18 }}>
              <H3>Basics</H3>
              <Field label="Listing title" hint="A short, catchy headline">
                <TextInput value={title} onChangeText={setTitle} placeholder="Sunny 2BR in Crown Heights with rooftop" placeholderTextColor={C.ink4} style={s.input} />
              </Field>
              <Field label="Description" hint="Describe the space, neighborhood, and vibe">
                <TextInput value={desc} onChangeText={setDesc} placeholder="Tell renters what makes this place special..." placeholderTextColor={C.ink4} multiline numberOfLines={5} style={[s.input, { minHeight: 120, paddingTop: 12 }]} />
              </Field>
              <Field label="Property type">
                <View style={s.optionRow}>
                  {(['apartment', 'condo', 'house', 'townhouse'] as const).map((t) => (
                    <Pressable key={t} onPress={() => setPropType(t)} style={[s.optBtn, propType === t && s.optBtnActive]}>
                      <Text style={[s.optBtnText, propType === t && s.optBtnTextActive]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
                    </Pressable>
                  ))}
                </View>
              </Field>
              <Field label="Room type">
                <View style={s.optionRow}>
                  {([['entire', '🏠 Entire unit'], ['private', '🛏️ Private room'], ['shared', '👥 Shared room']] as const).map(([k, l]) => (
                    <Pressable key={k} onPress={() => setRoomType(k as any)} style={[s.optBtn, roomType === k && s.optBtnActive]}>
                      <Text style={[s.optBtnText, roomType === k && s.optBtnTextActive]}>{l}</Text>
                    </Pressable>
                  ))}
                </View>
              </Field>
            </View>
          ) : null}

          {step === 1 ? (
            <View style={{ gap: 18 }}>
              <H3>Details</H3>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field label="Monthly rent" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="$1,850" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="Square feet" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="850" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
              </View>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field label="Bedrooms" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="2" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="Bathrooms" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="1" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="Existing roommates" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="0" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
              </View>
            </View>
          ) : null}

          {step === 2 ? (
            <View style={{ gap: 18 }}>
              <H3>Location</H3>
              <Field label="Street address">
                <TextInput placeholder="1247 Park Place" placeholderTextColor={C.ink4} style={s.input} />
              </Field>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field label="Neighborhood" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="Crown Heights" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="City" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="Brooklyn" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
              </View>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field label="State" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="NY" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="ZIP code" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="11213" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
              </View>
              <View style={s.mapPreview}>
                <Text style={{ fontSize: 64 }}>🗺️</Text>
                <Text style={{ fontSize: 13, color: C.ink3, marginTop: 8 }}>Map preview will appear here</Text>
              </View>
            </View>
          ) : null}

          {step === 3 ? (
            <View style={{ gap: 18 }}>
              <H3>Amenities</H3>
              <Sub>Select everything that applies</Sub>
              <View style={s.amenityGrid}>
                {AMENITIES.map((a) => (
                  <Pressable key={a} onPress={() => togglePick(a)} style={[s.amenityChip, picked.includes(a) && s.amenityChipActive]}>
                    <View style={[s.checkSm, picked.includes(a) && { backgroundColor: C.primary, borderColor: C.primary }]}>
                      {picked.includes(a) ? <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>✓</Text> : null}
                    </View>
                    <Text style={[{ fontSize: 14, color: C.ink2 }, picked.includes(a) && { color: C.primaryDark, fontWeight: '700' }]}>{a}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {step === 4 ? (
            <View style={{ gap: 18 }}>
              <H3>Photos</H3>
              <Sub>Upload up to 10 photos. Drag to reorder.</Sub>
              <View style={s.photoGrid}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                  <View key={i} style={s.photoSlot}>
                    {i === 0 ? (
                      <View style={[s.photoFilled, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any) : { backgroundColor: C.primary }]}>
                        <Text style={{ fontSize: 32 }}>🏙️</Text>
                        <View style={s.coverBadge}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>COVER</Text></View>
                      </View>
                    ) : i === 1 || i === 2 ? (
                      <View style={[s.photoFilled, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${i === 1 ? '#4ECDC4, #5B7FFF' : '#3ECF8E, #4ECDC4'})` } as any) : { backgroundColor: C.secondary }]}>
                        <Text style={{ fontSize: 28 }}>{i === 1 ? '🛋️' : '🌳'}</Text>
                      </View>
                    ) : (
                      <Pressable style={s.photoEmpty}><Text style={{ fontSize: 28, color: C.ink4 }}>+</Text></Pressable>
                    )}
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {step === 5 ? (
            <View style={{ gap: 18 }}>
              <H3>Availability</H3>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field label="Available from" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="Feb 1, 2026" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="Lease term" containerStyle={{ flex: 1 }}>
                  <TextInput placeholder="12 months" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
              </View>
              <Field label="Security deposit">
                <TextInput placeholder="$1,850" placeholderTextColor={C.ink4} style={s.input} />
              </Field>
            </View>
          ) : null}

          {step === 6 ? (
            <View style={{ gap: 18 }}>
              <H3>Review & publish</H3>
              <View style={s.reviewBlock}>
                <View style={[s.reviewHero, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any) : { backgroundColor: C.primary }]}>
                  <Text style={{ fontSize: 56 }}>🏙️</Text>
                </View>
                <View style={{ padding: 18 }}>
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: 20 }}>$1,850/mo</Text>
                  <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>1247 Park Place · Crown Heights, Brooklyn</Text>
                  <Text style={{ fontSize: 13, color: C.ink3, marginTop: 6 }}>2BR · 1BA · 850 sqft · Available Feb 1</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                    {picked.slice(0, 6).map((a) => <Badge key={a} variant="neutral">{a}</Badge>)}
                  </View>
                </View>
              </View>
            </View>
          ) : null}

          <View style={s.footerRow}>
            <Button label="← Back" variant="outline" onPress={() => setStep(Math.max(0, step - 1))} />
            <Button label={step === STEPS.length - 1 ? 'Publish listing' : 'Continue →'} onPress={() => setStep(Math.min(STEPS.length - 1, step + 1))} />
          </View>
        </Card>

        <View style={{ width: 280, gap: 16 }}>
          <Card>
            <H3 style={{ marginBottom: 12 }}>💡 Tips for this step</H3>
            <Text style={{ fontSize: 13, color: C.ink2, lineHeight: 19 }}>
              {step === 0 ? 'A clear, specific title gets 2.4× more clicks. Mention the neighborhood and a standout feature.' :
               step === 1 ? 'Listings priced within 5% of comparable units get inquiries 3 days faster on average.' :
               step === 2 ? 'Renters search by neighborhood. Make sure to pick the most accurate one — not just the nearest.' :
               step === 3 ? 'Listings with 8+ amenities get 40% more inquiries. Be honest — renters report mismatches.' :
               step === 4 ? 'A bright, well-staged cover photo can double your inquiry rate. Use a wide-angle shot.' :
               step === 5 ? 'Listings available within 30 days get prioritized in search results.' :
               'Once you publish, your listing goes live in under a minute. You can edit anytime.'}
            </Text>
          </Card>
        </View>
      </View>
    </ScrollView>
    </WebPage>
  );
}

const Field = ({ label, hint, children, containerStyle }: { label: string; hint?: string; children: React.ReactNode; containerStyle?: any }) => (
  <View style={containerStyle}>
    <Text style={s.label}>{label}</Text>
    {hint ? <Text style={s.hint}>{hint}</Text> : null}
    {children}
  </View>
);

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24, gap: 0 },
  stepItem: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  stepLabel: { fontSize: 12, color: C.ink3, marginLeft: 8, fontWeight: '600' },
  stepLine: { flex: 1, height: 2, backgroundColor: C.line, marginHorizontal: 12 },
  bodyRow: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  label: { fontSize: 13, color: C.ink2, fontWeight: '700', marginBottom: 4 },
  hint: { fontSize: 12, color: C.ink3, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  optBtnActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  optBtnText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  optBtnTextActive: { color: C.primaryDark },
  amenityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  amenityChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, width: 'calc(33.333% - 7px)' as any },
  amenityChipActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  checkSm: { width: 16, height: 16, borderRadius: 4, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  mapPreview: { aspectRatio: 16 / 7, backgroundColor: C.bg2, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.line, borderStyle: 'dashed' as any },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoSlot: { width: 'calc(20% - 8px)' as any, aspectRatio: 1 },
  photoFilled: { flex: 1, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  photoEmpty: { flex: 1, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.line, borderStyle: 'dashed' as any, backgroundColor: C.bg2 },
  coverBadge: { position: 'absolute' as any, top: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  reviewBlock: { borderRadius: R.lg, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  reviewHero: { aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center' },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 28, paddingTop: 20, borderTopWidth: 1, borderTopColor: C.lineLight },
});
