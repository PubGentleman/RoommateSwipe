import React, { useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { createListing, ListingData, uploadListingPhoto } from '../../services/listingService';

const STEPS = ['Basics', 'Details', 'Location', 'Amenities', 'Photos', 'Availability', 'Review'];

const AMENITIES = [
  'In-unit laundry', 'Dishwasher', 'AC', 'Gym', 'Elevator', 'Parking',
  'Pet-friendly', 'Rooftop', 'Doorman', 'Hardwood floors', 'Balcony', 'Pool',
];

type Form = {
  title: string;
  description: string;
  propType: 'apartment' | 'condo' | 'house' | 'townhouse';
  roomType: 'entire' | 'private' | 'shared';
  rent: string;
  sqft: string;
  bedrooms: string;
  bathrooms: string;
  existingRoommates: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  zip: string;
  amenities: string[];
  photos: string[];
  availableDate: string;
  leaseTerm: string;
  deposit: string;
};

const INITIAL: Form = {
  title: '', description: '',
  propType: 'apartment', roomType: 'entire',
  rent: '', sqft: '', bedrooms: '', bathrooms: '', existingRoommates: '',
  address: '', neighborhood: '', city: '', state: '', zip: '',
  amenities: ['In-unit laundry', 'Dishwasher'],
  photos: [],
  availableDate: '', leaseTerm: '12 months', deposit: '',
};

const num = (s: string) => {
  const n = Number(String(s).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export default function WebCreateListingScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(INITIAL);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const togglePick = (a: string) => set('amenities', form.amenities.includes(a) ? form.amenities.filter((x) => x !== a) : [...form.amenities, a]);

  const fileInputRef = useRef<any>(null);
  const [uploading, setUploading] = useState(false);

  const onPickPhotos = () => {
    if (Platform.OS !== 'web') {
      notify('Photo upload is currently web-only here. Use the mobile app to upload from your phone.');
      return;
    }
    fileInputRef.current?.click?.();
  };

  const compressImage = async (file: File, maxDim = 1920, quality = 0.82): Promise<string> => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new (window as any).Image();
      img.onload = () => {
        try {
          const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.round(img.width * ratio);
          const h = Math.round(img.height * ratio);
          const canvas = (window as any).document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob: Blob | null) => {
            URL.revokeObjectURL(url);
            if (!blob) { resolve(URL.createObjectURL(file)); return; }
            resolve(URL.createObjectURL(blob));
          }, 'image/jpeg', quality);
        } catch {
          URL.revokeObjectURL(url);
          resolve(URL.createObjectURL(file));
        }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')); };
      img.src = url;
    });
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!user) { notify('Please log in first'); return; }
    const remainingSlots = 20 - form.photos.length;
    if (remainingSlots <= 0) { notify('You can upload up to 20 photos'); return; }
    const list = Array.from(files).slice(0, remainingSlots);
    setUploading(true);
    try {
      await Promise.all(list.map(async (f) => {
        let objectUrl = '';
        try {
          objectUrl = await compressImage(f);
          const safeName = (f.name || 'photo.jpg').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
          const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}.jpg`;
          const url = await uploadListingPhoto(user.id, objectUrl, uniqueName);
          setForm((prev) => ({ ...prev, photos: [...prev.photos, url] }));
        } catch (err: any) {
          notify(err?.message || `Could not upload ${f.name}`);
        } finally {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
        }
      }));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const canAdvance = (): string | null => {
    if (step === 0 && !form.title.trim()) return 'Add a title to continue';
    if (step === 1 && (num(form.rent) <= 0)) return 'Add a monthly rent';
    if (step === 2 && (!form.city.trim() || !form.state.trim())) return 'City and state are required';
    return null;
  };

  const buildPayload = (active: boolean): ListingData => ({
    title: form.title.trim(),
    description: form.description.trim() || undefined,
    rent: num(form.rent),
    bedrooms: form.bedrooms ? num(form.bedrooms) : undefined,
    bathrooms: form.bathrooms ? num(form.bathrooms) : undefined,
    sqft: form.sqft ? num(form.sqft) : undefined,
    property_type: form.propType,
    room_type: form.roomType,
    address: form.address.trim() || undefined,
    neighborhood: form.neighborhood.trim() || undefined,
    city: form.city.trim() || 'TBD',
    state: form.state.trim() || 'TBD',
    zip_code: form.zip.trim() || undefined,
    amenities: form.amenities,
    photos: form.photos,
    available_date: form.availableDate.trim() || undefined,
    is_active: active,
  });

  const onSaveDraft = async () => {
    if (!user) { notify('Please log in to save a draft'); return; }
    if (!form.title.trim()) {
      setError('Add a title before saving a draft');
      setStep(0);
      return;
    }
    setError(null);
    setPublishing(true);
    try {
      await createListing(user.id, buildPayload(false));
      notify('Draft saved to My Listings');
      try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ }
    } catch (e: any) {
      console.warn('[CreateListing] draft save failed', e);
      setError(e?.message || 'Could not save draft. Please try again.');
    } finally {
      setPublishing(false);
    }
  };

  const onContinue = async () => {
    const block = canAdvance();
    if (block) { setError(block); return; }
    setError(null);
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    if (!user) { notify('Please log in to publish'); return; }
    setPublishing(true);
    try {
      const listing = await createListing(user.id, buildPayload(true));
      notify('Listing published');
      try {
        if (listing?.id) navigation.navigate('WebHostListingDetail' as any, { id: listing.id });
        else navigation.navigate('WebHostDashboard' as any);
      } catch { /* no-op */ }
    } catch (e: any) {
      console.warn('[CreateListing] publish failed', e);
      setError(e?.message || 'Could not publish listing. Please try again.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={s.headerRow}>
          <View>
            <H2>Create new listing</H2>
            <Sub>Step {step + 1} of {STEPS.length} · {STEPS[step]}</Sub>
          </View>
          <Button label={publishing ? 'Saving…' : 'Save draft'} variant="outline" onPress={onSaveDraft} />
        </View>

        <View style={s.stepperRow}>
          {STEPS.map((label, i) => (
            <View key={label} style={s.stepItem}>
              <Pressable onPress={() => i < step && setStep(i)} style={[s.stepDot, i <= step && { backgroundColor: C.primary, borderColor: C.primary }]}>
                {i < step ? <Feather name="check" size={12} color="#fff" /> : (
                  <Text style={{ color: i === step ? '#fff' : C.ink4, fontSize: 12, fontWeight: '700' }}>{i + 1}</Text>
                )}
              </Pressable>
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
                  <TextInput value={form.title} onChangeText={(v) => set('title', v)} placeholder="Sunny 2BR in Crown Heights with rooftop" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <Field label="Description" hint="Describe the space, neighborhood, and vibe">
                  <TextInput value={form.description} onChangeText={(v) => set('description', v)} placeholder="Tell renters what makes this place special..." placeholderTextColor={C.ink4} multiline numberOfLines={5} style={[s.input, { minHeight: 120, paddingTop: 12 }]} />
                </Field>
                <Field label="Property type">
                  <View style={s.optionRow}>
                    {(['apartment', 'condo', 'house', 'townhouse'] as const).map((t) => (
                      <Pressable key={t} onPress={() => set('propType', t)} style={[s.optBtn, form.propType === t && s.optBtnActive]}>
                        <Text style={[s.optBtnText, form.propType === t && s.optBtnTextActive]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
                      </Pressable>
                    ))}
                  </View>
                </Field>
                <Field label="Room type">
                  <View style={s.optionRow}>
                    {([['entire', 'Entire unit'], ['private', 'Private room'], ['shared', 'Shared room']] as const).map(([k, l]) => (
                      <Pressable key={k} onPress={() => set('roomType', k)} style={[s.optBtn, form.roomType === k && s.optBtnActive]}>
                        <Text style={[s.optBtnText, form.roomType === k && s.optBtnTextActive]}>{l}</Text>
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
                    <TextInput value={form.rent} onChangeText={(v) => set('rent', v)} placeholder="1850" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                  <Field label="Square feet" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.sqft} onChangeText={(v) => set('sqft', v)} placeholder="850" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                </View>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="Bedrooms" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.bedrooms} onChangeText={(v) => set('bedrooms', v)} placeholder="2" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                  <Field label="Bathrooms" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.bathrooms} onChangeText={(v) => set('bathrooms', v)} placeholder="1" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                  <Field label="Existing roommates" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.existingRoommates} onChangeText={(v) => set('existingRoommates', v)} placeholder="0" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                </View>
              </View>
            ) : null}

            {step === 2 ? (
              <View style={{ gap: 18 }}>
                <H3>Location</H3>
                <Field label="Street address">
                  <TextInput value={form.address} onChangeText={(v) => set('address', v)} placeholder="1247 Park Place" placeholderTextColor={C.ink4} style={s.input} />
                </Field>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="Neighborhood" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.neighborhood} onChangeText={(v) => set('neighborhood', v)} placeholder="Crown Heights" placeholderTextColor={C.ink4} style={s.input} />
                  </Field>
                  <Field label="City" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.city} onChangeText={(v) => set('city', v)} placeholder="Brooklyn" placeholderTextColor={C.ink4} style={s.input} />
                  </Field>
                </View>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="State" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.state} onChangeText={(v) => set('state', v)} placeholder="NY" placeholderTextColor={C.ink4} style={s.input} />
                  </Field>
                  <Field label="ZIP code" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.zip} onChangeText={(v) => set('zip', v)} placeholder="11213" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                </View>
                <View style={s.mapPreview}>
                  <Feather name="map" size={48} color={C.ink4} />
                  <Text style={{ fontSize: 13, color: C.ink3, marginTop: 8 }}>Map preview will appear after publishing</Text>
                </View>
              </View>
            ) : null}

            {step === 3 ? (
              <View style={{ gap: 18 }}>
                <H3>Amenities</H3>
                <Sub>Select everything that applies</Sub>
                <View style={s.amenityGrid}>
                  {AMENITIES.map((a) => {
                    const on = form.amenities.includes(a);
                    return (
                      <Pressable key={a} onPress={() => togglePick(a)} style={[s.amenityChip, on && s.amenityChipActive]}>
                        <View style={[s.checkSm, on && { backgroundColor: C.primary, borderColor: C.primary }]}>
                          {on ? <Feather name="check" size={10} color="#fff" /> : null}
                        </View>
                        <Text style={[{ fontSize: 14, color: C.ink2 }, on && { color: C.primaryDark, fontWeight: '700' }]}>{a}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {step === 4 ? (
              <View style={{ gap: 18 }}>
                <H3>Photos</H3>
                <Sub>Upload up to 20 photos. The first photo will be your cover image.</Sub>

                {Platform.OS === 'web' ? (
                  // @ts-ignore - native web element
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: 'none' } as any}
                    onChange={(e: any) => handleFiles(e.target.files)}
                  />
                ) : null}

                <Pressable
                  onPress={onPickPhotos}
                  disabled={uploading || form.photos.length >= 20}
                  style={[s.uploadDrop, (uploading || form.photos.length >= 20) ? { opacity: 0.6 } : null]}
                >
                  {uploading ? (
                    <>
                      <ActivityIndicator color={C.primary} />
                      <Text style={{ marginTop: 10, fontSize: 14, color: C.ink2, fontWeight: '600' }}>Uploading…</Text>
                    </>
                  ) : (
                    <>
                      <Feather name="upload-cloud" size={36} color={C.ink3} />
                      <Text style={{ marginTop: 10, fontSize: 15, color: C.ink, fontWeight: '700' }}>
                        {form.photos.length >= 20 ? 'Photo limit reached' : 'Click to upload photos'}
                      </Text>
                      <Text style={{ marginTop: 4, fontSize: 12, color: C.ink3 }}>
                        JPG, PNG, or WebP · up to 20 photos
                      </Text>
                    </>
                  )}
                </Pressable>

                {form.photos.length > 0 ? (
                  <View style={s.thumbGrid}>
                    {form.photos.map((url, i) => (
                      <View key={`${url}-${i}`} style={s.thumbWrap}>
                        <Image source={{ uri: url }} style={s.thumb} resizeMode="cover" />
                        {i === 0 ? (
                          <View style={s.coverBadge}>
                            <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>COVER</Text>
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => {
                              const next = [...form.photos];
                              const [moved] = next.splice(i, 1);
                              next.unshift(moved);
                              set('photos', next);
                            }}
                            style={s.makeCoverBtn}
                          >
                            <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>Set cover</Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() => set('photos', form.photos.filter((_, j) => j !== i))}
                          style={s.removeThumbBtn}
                          accessibilityLabel="Remove photo"
                        >
                          <Feather name="x" size={14} color="#fff" />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}

                <Sub style={{ fontSize: 12 }}>
                  Tip: a bright, well-staged cover photo can double your inquiry rate.
                </Sub>
              </View>
            ) : null}

            {step === 5 ? (
              <View style={{ gap: 18 }}>
                <H3>Availability</H3>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="Available from" containerStyle={{ flex: 1 }} hint="YYYY-MM-DD">
                    <TextInput value={form.availableDate} onChangeText={(v) => set('availableDate', v)} placeholder="2026-02-01" placeholderTextColor={C.ink4} style={s.input} />
                  </Field>
                  <Field label="Lease term" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.leaseTerm} onChangeText={(v) => set('leaseTerm', v)} placeholder="12 months" placeholderTextColor={C.ink4} style={s.input} />
                  </Field>
                </View>
                <Field label="Security deposit">
                  <TextInput value={form.deposit} onChangeText={(v) => set('deposit', v)} placeholder="1850" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                </Field>
              </View>
            ) : null}

            {step === 6 ? (
              <View style={{ gap: 18 }}>
                <H3>Review & publish</H3>
                <View style={s.reviewBlock}>
                  <View style={[s.reviewHero, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any) : { backgroundColor: C.primary }]}>
                    <Feather name="home" size={56} color="#fff" />
                  </View>
                  <View style={{ padding: 18 }}>
                    <Text style={{ fontWeight: '800', color: C.ink, fontSize: 20 }}>${num(form.rent).toLocaleString()}/mo</Text>
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>
                      {[form.address, form.neighborhood, form.city, form.state].filter(Boolean).join(' · ') || 'Address pending'}
                    </Text>
                    <Text style={{ fontSize: 13, color: C.ink3, marginTop: 6 }}>
                      {form.bedrooms || '?'}BR · {form.bathrooms || '?'}BA{form.sqft ? ` · ${form.sqft} sqft` : ''}{form.availableDate ? ` · Available ${form.availableDate}` : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                      {form.amenities.slice(0, 6).map((a) => <Badge key={a} variant="neutral">{a}</Badge>)}
                    </View>
                  </View>
                </View>
              </View>
            ) : null}

            {error ? <Text style={{ color: C.error, marginTop: 16, fontSize: 13 }}>{error}</Text> : null}

            <View style={s.footerRow}>
              <Button label="← Back" variant="outline" onPress={() => { setError(null); setStep(Math.max(0, step - 1)); }} />
              <Button
                label={publishing ? 'Publishing…' : step === STEPS.length - 1 ? 'Publish listing' : 'Continue →'}
                onPress={onContinue}
              />
            </View>
            {publishing ? <View style={{ marginTop: 12, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View> : null}
          </Card>

          <View style={{ width: 280, gap: 16 }}>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                <Feather name="info" size={14} color={C.primary} />
                <H3 style={{ marginVertical: 0 }}>Tips for this step</H3>
              </View>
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
  reviewBlock: { borderRadius: R.lg, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  reviewHero: { aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center' },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 28, paddingTop: 20, borderTopWidth: 1, borderTopColor: C.lineLight },
  uploadDrop: { borderWidth: 2, borderColor: C.line, borderStyle: 'dashed' as any, borderRadius: R.md, paddingVertical: 36, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  thumbGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  thumbWrap: { width: 'calc(25% - 9px)' as any, aspectRatio: 1, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.bg2, position: 'relative' },
  thumb: { width: '100%', height: '100%' },
  coverBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: C.primary, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  makeCoverBtn: { position: 'absolute', bottom: 8, left: 8, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  removeThumbBtn: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
});
