/**
 * Places filters panel UI, built exactly to Designer's 08-filters spec (FILTERS-SPEC.md, filters.css,
 * filtersStyles.ts, html/, renders/). Shared by mobile web, desktop web, iOS and Android.
 *
 * - Phones (mobile web, iOS, Android): full-height sheet, pinned footer with Reset and "Show N places".
 * - Desktop: quick-chip row (Areas, Price, Beds/Baths, Pets, Move-in, More filters) with popovers,
 *   and a right side panel (460px) for More filters.
 * - Amenities: tri-state Any / Nice / Must.
 * - Subway badges: neutral #111 (no MTA colors), free for everyone (Plus gating removed per Errol, Dec 29).
 * - Dropped by Errol: No fee, By owner. Hidden until data exists: Fireplace, Views, Central AC, Concierge,
 *   Media room, Building age.
 * Logic lives in utils/placesFilters/* and hooks/usePlacesFilters.ts.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Pressable, ScrollView, TextInput, Modal, StyleSheet, Platform, ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filtersD3, FILTERS_COLORS as K, DISPLAY_FONT } from './filtersStyles';
import { HOST_FILTERS_ENABLED } from '../../utils/placesFilters/hostFilters';
import { getNeighborhoodsForCity } from '../../constants/neighborhoods';
import { DESIGNER_AMENITY_ORDER, getPlacesAmenity, HIDDEN_UNTIL_DATA_AMENITIES } from '../../utils/placesFilters/amenityCatalog';
import {
  countActivePlacesFilters,
  PLACES_SUBWAY_LINES,
  resetPlacesFilters,
  sanitizePlacesFilters,
  setAmenityImportance,
  type AmenityImportance,
  type PlacesBedOption,
  type PlacesFilterState,
  type PlacesHostType,
} from '../../utils/placesFilters/model';
import { placesFilterChips } from '../../utils/placesFilters/chips';
import { countPlaces, showPlacesLabel } from '../../services/placesFilterService';
import { placesFiltersKey } from '../../utils/placesFilters/model';

export type PlacesFiltersSurface = 'mobile' | 'desktop' | 'ios' | 'android';

export interface PlacesFiltersPanelProps {
  visible: boolean;
  surface: PlacesFiltersSurface;
  /** Committed (applied) filters. The panel edits a draft until "Show N places". */
  filters: PlacesFilterState;
  onApply: (next: PlacesFilterState) => void;
  onClose: () => void;
  excludeHostId?: string | null;
  /** Commute section shows only when the renter saved a work/school place. */
  hasCommuteDestination?: boolean;
  /** Optional client-side count (e.g. when the feed applies extra non-panel constraints). */
  countOverride?: (draft: PlacesFilterState) => Promise<number> | number;
  /** Called when Reset is pressed, so the screen can also drop typed phrase pills from the search box. */
  onReset?: () => void;
  /** Desktop: which quick popover to open ('more' opens the side panel). */
  desktopPopover?: DesktopPopover | null;
  /** Desktop popover: window position measured under the quick-filter row (anchored under the row). */
  popoverAnchor?: { top: number; left: number } | null;
  /** Web Discover: fit-weight editor shown as the first section of the full Filters sheet. */
  fitSection?: React.ReactNode;
  /** Increment to scroll the full Filters sheet to the fit section. */
  scrollToFitSection?: number;
}

export type DesktopPopover = 'areas' | 'price' | 'beds' | 'pets' | 'movein' | 'more';

const SLIDER_MAX = 10000;
const SLIDER_STEP = 50;
const PHONE_NEIGHBORHOODS = ['Williamsburg', 'Bed-Stuy', 'Bushwick', 'Greenpoint', 'Crown Heights', 'Astoria', 'Park Slope'];
const DISPLAY_HOOD: Record<string, string> = { 'Bed-Stuy': 'Bedford-Stuyvesant' };
const UNIT_ROWS = ['washer_dryer_in_unit', 'dishwasher', 'air_conditioning', 'private_outdoor_space', 'furnished', 'utilities_included'];
const BUILDING_ROWS = DESIGNER_AMENITY_ORDER.filter((id) => !UNIT_ROWS.includes(id) && !(HIDDEN_UNTIL_DATA_AMENITIES as readonly string[]).includes(id));
const DESIGNER_LINES = PLACES_SUBWAY_LINES.filter((l) => l !== 'SIR');

const money = (n: number) => '$' + n.toLocaleString('en-US');
const digits = (t: string) => t.replace(/[^0-9]/g, '');

function isoLocal(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function firstOfNextMonth(now = new Date()): string {
  return isoLocal(new Date(now.getFullYear(), now.getMonth() + 1, 1));
}
function shortDate(isoDate: string): string {
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ---------------------------------------------------------------------------------------------
// Small controls
// ---------------------------------------------------------------------------------------------

function Option({ label, on, onPress, role = 'checkbox', testID }: { label: string; on: boolean; onPress: () => void; role?: 'checkbox' | 'radio'; testID?: string }) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole={role}
      {...(role === 'radio' ? { accessibilityState: { checked: on }, 'aria-checked': on } : { accessibilityState: { checked: on }, 'aria-checked': on })}
      style={[st.opt, on && st.optOn]}
    >
      <Text style={[st.optText, on && st.optTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Section({ title, help, children, first }: { title: string; help?: string; children: React.ReactNode; first?: boolean }) {
  return (
    <View style={[st.sec, first && { borderTopWidth: 0 }]}>
      <Text style={st.secTitle} accessibilityRole="header">{title}</Text>
      {help ? <Text style={st.help}>{help}</Text> : null}
      <View style={{ marginTop: help ? 0 : 10 }}>{children}</View>
    </View>
  );
}

function Sub({ children, top }: { children: React.ReactNode; top?: number }) {
  return <Text style={[st.sub, top != null && { marginTop: top }]}>{children}</Text>;
}

function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (t: string) => void; placeholder: string; label: string }) {
  return (
    <View style={st.sf}>
      <Text aria-hidden style={{ color: K.muted, fontSize: 18 }}>⌕</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={K.muted}
        accessibilityLabel={label}
        style={st.sfInput}
      />
    </View>
  );
}

function MoneyInput({ label, value, placeholder, onChange, testID }: { label: string; value: number | null; placeholder: string; onChange: (n: number | null) => void; testID?: string }) {
  const [text, setText] = useState(value != null ? value.toLocaleString('en-US') : '');
  const [focus, setFocus] = useState(false);
  useEffect(() => { setText(value != null ? value.toLocaleString('en-US') : ''); }, [value]);
  return (
    <View style={st.pf}>
      <Text style={st.pl}>{label}</Text>
      <View style={[st.inp, focus && st.inpFocus]}>
        <Text style={[st.inpText, value == null && { color: K.muted }]}>$</Text>
        <TextInput
          testID={testID}
          value={text}
          placeholder={placeholder}
          placeholderTextColor={K.muted}
          keyboardType="numeric"
          inputMode="numeric"
          accessibilityLabel={label}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onChangeText={(t) => {
            const d = digits(t);
            setText(d ? Number(d).toLocaleString('en-US') : '');
            onChange(d ? Number(d) : null);
          }}
          style={[st.inpText, { flex: 1, minWidth: 0, alignSelf: 'stretch', padding: 0 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
        />
      </View>
    </View>
  );
}

/** Dual range slider, $0 to $10,000+, step $50 (spec section 3 #2). */
function RangeSlider({ min, max, onChange }: { min: number | null; max: number | null; onChange: (min: number | null, max: number | null) => void }) {
  const [w, setW] = useState(0);
  const lo = min ?? 0;
  const hi = max ?? SLIDER_MAX;
  const pct = (v: number) => Math.max(0, Math.min(1, v / SLIDER_MAX));
  const drag = useRef<{ which: 'min' | 'max' } | null>(null);
  const valueAt = (x: number) => Math.round((Math.max(0, Math.min(w, x)) / Math.max(1, w)) * SLIDER_MAX / SLIDER_STEP) * SLIDER_STEP;
  const setFromX = (x: number, which: 'min' | 'max') => {
    const v = valueAt(x);
    if (which === 'min') onChange(v <= 0 ? null : Math.min(v, hi), max);
    else onChange(min, v >= SLIDER_MAX ? null : Math.max(v, lo));
  };
  const keyMove = (which: 'min' | 'max', e: any) => {
    const k = e?.nativeEvent?.key ?? e?.key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowDown' && k !== 'ArrowUp') return;
    e?.preventDefault?.();
    const step = (e?.shiftKey || e?.nativeEvent?.shiftKey) ? 250 : SLIDER_STEP;
    const dir = k === 'ArrowLeft' || k === 'ArrowDown' ? -1 : 1;
    if (which === 'min') { const v = Math.max(0, Math.min(hi, lo + dir * step)); onChange(v <= 0 ? null : v, max); }
    else { const v = Math.min(SLIDER_MAX, Math.max(lo, hi + dir * step)); onChange(min, v >= SLIDER_MAX ? null : v); }
  };
  const webKeys = (which: 'min' | 'max') => (Platform.OS === 'web' ? ({ onKeyDown: (e: any) => keyMove(which, e) } as any) : {});
  return (
    <View
      style={st.slider}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => {
        const x = e.nativeEvent.locationX;
        const which = Math.abs(x - pct(lo) * w) <= Math.abs(x - pct(hi) * w) ? 'min' : 'max';
        drag.current = { which };
        setFromX(x, which);
      }}
      onResponderMove={(e) => { if (drag.current) setFromX(e.nativeEvent.locationX, drag.current.which); }}
      onResponderRelease={() => { drag.current = null; }}
    >
      <View style={st.track} />
      <View style={[st.fill, { left: pct(lo) * w, width: Math.max(0, (pct(hi) - pct(lo)) * w) }]} />
      <View
        style={[st.thumb, { left: pct(lo) * w }]}
        {...({ tabIndex: 0, role: 'slider' } as any)}
        accessibilityRole={'adjustable' as any}
        accessibilityLabel="Minimum price"
        accessibilityValue={{ text: money(lo) } as any}
        {...webKeys('min')}
      />
      <View
        style={[st.thumb, { left: pct(hi) * w }]}
        {...({ tabIndex: 0, role: 'slider' } as any)}
        accessibilityRole={'adjustable' as any}
        accessibilityLabel="Maximum price"
        accessibilityValue={{ text: max == null ? '$10,000+' : money(hi) } as any}
        {...webKeys('max')}
      />
    </View>
  );
}

function LineBadge({ line, on, onPress }: { line: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      {...({ 'aria-checked': on } as any)}
      accessibilityLabel={line + ' train'}
      style={st.lineWrap}
    >
      {on ? <View style={st.lineOuterRing} pointerEvents="none" /> : null}
      <View style={[st.line, on && st.lineOn]}>
        <Text style={[st.lineText, on && st.lineTextOn]}>{line}</Text>
      </View>
    </Pressable>
  );
}

function TriState({ name, value, onChange, compact }: { name: string; value: AmenityImportance | undefined; onChange: (v: AmenityImportance | null) => void; compact?: boolean }) {
  const seg = (k: 'off' | 'nice' | 'must', label: string, a11y: string) => {
    const on = (k === 'off' && !value) || value === k;
    return (
      <Pressable
        key={k}
        onPress={() => onChange(k === 'off' ? null : k)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        {...({ 'aria-checked': on } as any)}
        accessibilityLabel={name + ': ' + a11y}
        style={[st.sg, compact && { minWidth: 46, paddingHorizontal: 6 }, k === 'off' && on && st.sgAnyOn, k === 'nice' && on && st.sgNiceOn, k === 'must' && on && st.sgMustOn]}
      >
        <Text style={[st.sgText, k === 'off' && on && { color: K.muted, fontWeight: '700' }, k === 'nice' && on && { fontWeight: '800' }, k === 'must' && on && st.sgMustTextOn]}>
          {(k === 'nice' && on ? '★ ' : '') + (k === 'must' && on ? '✓ ' : '') + label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={st.arow}>
      <Text style={st.arowName}>{name}</Text>
      <View style={st.tri} accessibilityRole={'radiogroup' as any} accessibilityLabel={name}>
        {seg('off', 'Any', 'Any')}
        {seg('nice', 'Nice', 'Nice-to-have')}
        {seg('must', 'Must', 'Must-have')}
      </View>
    </View>
  );
}

function DateField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  if (Platform.OS === 'web') {
    return React.createElement('input', {
      type: 'date',
      value: value ?? '',
      'aria-label': 'Move-in date',
      onChange: (e: any) => onChange(e.target.value || null),
      style: { height: 48, border: '1px solid rgba(17,17,17,0.24)', borderRadius: 12, padding: '0 12px', fontSize: 16, color: '#111', marginTop: 10 },
    });
  }
  const DateTimePicker = require('@react-native-community/datetimepicker').default;
  return (
    <View style={{ marginTop: 10 }}>
      <DateTimePicker
        value={value ? new Date(value + 'T00:00:00') : new Date()}
        mode="date"
        display={Platform.OS === 'ios' ? 'inline' : 'default'}
        minimumDate={new Date()}
        onChange={(_e: any, d?: Date) => { if (d) onChange(isoLocal(d)); }}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------------------------

type Patch = (p: Partial<PlacesFilterState>) => void;

function NeighborhoodsSection({ d, patch }: { d: PlacesFilterState; patch: Patch }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const every = useMemo(() => getNeighborhoodsForCity('new york').map((n) => n.label), []);
  const list = q.trim()
    ? every.filter((n) => (DISPLAY_HOOD[n] ?? n).toLowerCase().includes(q.trim().toLowerCase()) || n.toLowerCase().includes(q.trim().toLowerCase()))
    : all ? every : Array.from(new Set([...PHONE_NEIGHBORHOODS, ...d.neighborhoods]));
  const toggle = (n: string) => patch({ neighborhoods: d.neighborhoods.includes(n) ? d.neighborhoods.filter((x) => x !== n) : [...d.neighborhoods, n] });
  return (
    <Section title="Neighborhoods" help="Pick one or more." first>
      <SearchField value={q} onChange={setQ} placeholder="Search neighborhoods" label="Search neighborhoods" />
      <View style={st.opts} accessibilityRole={'group' as any} accessibilityLabel="Neighborhoods">
        {list.map((n) => <Option key={n} label={DISPLAY_HOOD[n] ?? n} on={d.neighborhoods.includes(n)} onPress={() => toggle(n)} />)}
      </View>
      {!q.trim() ? (
        <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" style={st.moreLink}>
          <Text style={st.lnk}>{all ? 'Show fewer neighborhoods' : 'Show all neighborhoods'}</Text>
        </Pressable>
      ) : null}
    </Section>
  );
}

export function PriceSection({ d, patch, bare }: { d: PlacesFilterState; patch: Patch; bare?: boolean }) {
  const body = (
    <>
      <View style={st.vals}>
        <MoneyInput label="Minimum" value={d.priceMin} placeholder="No min" onChange={(n) => patch({ priceMin: n })} testID="places-price-min" />
        <Text style={st.dash} aria-hidden>–</Text>
        <MoneyInput label="Maximum" value={d.priceMax} placeholder="No max" onChange={(n) => patch({ priceMax: n })} testID="places-price-max" />
      </View>
      <RangeSlider min={d.priceMin} max={d.priceMax} onChange={(a, b) => patch({ priceMin: a, priceMax: b })} />
      <View style={[st.opts, { marginTop: 12 }]} accessibilityRole={'radiogroup' as any} accessibilityLabel="Quick price">
        {[1500, 2000, 3000].map((p) => (
          <Option key={p} role="radio" label={'Under $' + p / 1000 + 'k'} on={d.priceMax === p} onPress={() => patch({ priceMax: d.priceMax === p ? null : p })} />
        ))}
      </View>
    </>
  );
  if (bare) return <View>{body}</View>;
  return <Section title="Price" help="Monthly rent.">{body}</Section>;
}

export function BedsSection({ d, patch, bare }: { d: PlacesFilterState; patch: Patch; bare?: boolean }) {
  const bed = d.beds.length ? d.beds[0] : null;
  const body = (
    <>
      <Sub top={8}>Bedrooms</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Bedrooms">
        <Option role="radio" label="Any" on={bed == null} onPress={() => patch({ beds: [] })} />
        {([[0, 'Studio'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']] as Array<[PlacesBedOption, string]>).map(([v, label]) => (
          <Option key={v} role="radio" label={label} on={bed === v} onPress={() => patch({ beds: [v] })} />
        ))}
      </View>
      <Sub>Bathrooms</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Bathrooms">
        <Option role="radio" label="Any" on={d.bathsMin == null} onPress={() => patch({ bathsMin: null })} />
        {[1, 1.5, 2].map((b) => <Option key={b} role="radio" label={b + '+'} on={d.bathsMin === b} onPress={() => patch({ bathsMin: b })} />)}
      </View>
    </>
  );
  if (bare) return <View>{body}</View>;
  return <Section title="Beds and baths">{body}</Section>;
}

export function PetsSection({ d, patch, bare }: { d: PlacesFilterState; patch: Patch; bare?: boolean }) {
  const body = (
    <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Pets">
      <Option role="radio" label="Any" on={!d.petsOk} onPress={() => patch({ petsOk: false, pets: [] })} />
      <Option role="radio" label="Pets OK" on={d.petsOk} onPress={() => patch({ petsOk: true, pets: [] })} />
    </View>
  );
  if (bare) return <View>{body}</View>;
  return <Section title="Pets">{body}</Section>;
}

export function MoveInSection({ d, patch, bare }: { d: PlacesFilterState; patch: Patch; bare?: boolean }) {
  const today = isoLocal(new Date());
  const next = firstOfNextMonth();
  const [picking, setPicking] = useState(false);
  const isNow = !!d.moveInBy && d.moveInBy <= today;
  const isNext = d.moveInBy === next;
  const isCustom = !!d.moveInBy && !isNow && !isNext;
  const body = (
    <>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Move-in">
        <Option role="radio" label="Any time" on={!d.moveInBy} onPress={() => { setPicking(false); patch({ moveInBy: null }); }} />
        <Option role="radio" label="Available now" on={isNow} onPress={() => { setPicking(false); patch({ moveInBy: today }); }} />
        <Option role="radio" label={'By ' + shortDate(next)} on={isNext} onPress={() => { setPicking(false); patch({ moveInBy: next }); }} />
        <Option role="radio" label={isCustom && d.moveInBy ? 'By ' + shortDate(d.moveInBy) : 'Pick a date'} on={isCustom || picking} onPress={() => setPicking(true)} />
      </View>
      {picking ? <DateField value={isCustom ? d.moveInBy : null} onChange={(v) => patch({ moveInBy: v })} /> : null}
    </>
  );
  if (bare) return <View>{body}</View>;
  return <Section title="Move-in">{body}</Section>;
}

function RoomTypeSection({ d, patch }: { d: PlacesFilterState; patch: Patch }) {
  const rt = d.roomTypes[0] ?? null;
  return (
    <Section title="Room type and rent per person" help="Rhome filters.">
      <Sub top={8}>Room type</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Room type">
        <Option role="radio" label="Any" on={!rt} onPress={() => patch({ roomTypes: [] })} />
        <Option role="radio" label="Private room" on={rt === 'room'} onPress={() => patch({ roomTypes: ['room'] })} />
        <Option role="radio" label="Shared room" on={rt === 'shared_room'} onPress={() => patch({ roomTypes: ['shared_room'] })} />
        <Option role="radio" label="Whole apartment" on={rt === 'entire'} onPress={() => patch({ roomTypes: ['entire'] })} />
      </View>
      <Sub>Rent per person</Sub>
      <View style={st.vals}>
        <MoneyInput label="Up to, per person" value={d.perPersonMax} placeholder="No max" onChange={(n) => patch({ perPersonMax: n })} testID="places-per-person-max" />
        <View style={st.pf} />
      </View>
      <Text style={[st.help, { marginTop: 6, marginBottom: 0 }]}>Whole apartments of 2+ bedrooms use rent ÷ bedrooms. Rooms use the room rent.</Text>
    </Section>
  );
}

function LinesSection({ d, patch }: { d: PlacesFilterState; patch: Patch }) {
  return (
    <Section title="Near subway lines" help="Places within a short walk of these lines.">
      <View style={st.lines} accessibilityRole={'group' as any} accessibilityLabel="Subway lines">
        {DESIGNER_LINES.map((l) => (
          <LineBadge key={l} line={l} on={d.subwayLines.includes(l)} onPress={() => patch({ subwayLines: d.subwayLines.includes(l) ? d.subwayLines.filter((x) => x !== l) : [...d.subwayLines, l] })} />
        ))}
      </View>
    </Section>
  );
}

function CommuteWalkSection({ d, patch, hasCommute }: { d: PlacesFilterState; patch: Patch; hasCommute: boolean }) {
  return (
    <Section title="Commute and walk times">
      {hasCommute ? (
        <>
          <Sub top={8}>Commute to your work or school</Sub>
          <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Commute time">
            <Option role="radio" label="Any" on={d.commuteMaxMin == null} onPress={() => patch({ commuteMaxMin: null })} />
            {[30, 45, 60].map((m) => <Option key={m} role="radio" label={'Under ' + m + ' min'} on={d.commuteMaxMin === m} onPress={() => patch({ commuteMaxMin: m })} />)}
          </View>
          <Text style={[st.help, { marginTop: 6, marginBottom: 0 }]}>Uses the place you saved in your profile. It stays on your device.</Text>
        </>
      ) : null}
      <Sub>Walk to the subway</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Walk to the subway">
        <Option role="radio" label="Any" on={d.maxWalkToSubwayMin == null} onPress={() => patch({ maxWalkToSubwayMin: null })} />
        {[5, 10, 15, 20].map((m) => <Option key={m} role="radio" label={m + ' min'} on={d.maxWalkToSubwayMin === m} onPress={() => patch({ maxWalkToSubwayMin: m })} />)}
      </View>
    </Section>
  );
}

function LeaseSection({ d, patch }: { d: PlacesFilterState; patch: Patch }) {
  return (
    <Section title="Lease">
      <Sub top={8}>Lease or sublet</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Lease or sublet">
        <Option role="radio" label="Any" on={d.leaseKind === 'any'} onPress={() => patch({ leaseKind: 'any', subletsOnly: false })} />
        <Option role="radio" label="Lease" on={d.leaseKind === 'lease'} onPress={() => patch({ leaseKind: 'lease', subletsOnly: false })} />
        <Option role="radio" label="Sublet" on={d.leaseKind === 'sublet'} onPress={() => patch({ leaseKind: 'sublet', subletsOnly: true })} />
      </View>
      <Sub>Lease length</Sub>
      <View style={st.opts} accessibilityRole={'group' as any} accessibilityLabel="Lease length">
        {([['month_to_month', 'Month-to-month'], ['6_months', '6 months'], ['12_months', '12 months'], ['24_months', '24 months']] as const).map(([v, label]) => (
          <Option key={v} label={label} on={d.leaseLengths.includes(v)} onPress={() => patch({ leaseLengths: d.leaseLengths.includes(v) ? d.leaseLengths.filter((x) => x !== v) : [...d.leaseLengths, v] })} />
        ))}
      </View>
    </Section>
  );
}

function KeywordSection({ d, patch }: { d: PlacesFilterState; patch: Patch }) {
  return (
    <Section title="Keyword" help="Searches listing titles, descriptions and addresses.">
      <SearchField value={d.keyword} onChange={(t) => patch({ keyword: t })} placeholder="e.g. backyard, south-facing" label="Keyword" />
    </Section>
  );
}

/** Host type and minimum host rating. Controlled by HOST_FILTERS_ENABLED (utils/placesFilters/hostFilters.ts). Not Plus-gated. */
function HostSection({ d, patch }: { d: PlacesFilterState; patch: Patch }) {
  return (
    <Section title="Host">
      <Sub top={8}>Host type</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Host type">
        <Option role="radio" label="Any" on={d.hostType === 'any'} onPress={() => patch({ hostType: 'any' })} />
        {([['individual', 'Individual'], ['landlord', 'Landlord'], ['agent', 'Agent'], ['company', 'Company']] as Array<[PlacesHostType, string]>).map(([v, label]) => (
          <Option key={v} role="radio" label={label} on={d.hostType === v} onPress={() => patch({ hostType: v })} />
        ))}
      </View>
      <Sub>Min host rating</Sub>
      <View style={st.opts} accessibilityRole={'radiogroup' as any} accessibilityLabel="Min host rating">
        <Option role="radio" label="Any" on={d.minHostRating == null} onPress={() => patch({ minHostRating: null })} />
        {[3, 3.5, 4, 4.5].map((r) => <Option key={r} role="radio" label={r + '+'} on={d.minHostRating === r} onPress={() => patch({ minHostRating: r })} />)}
      </View>
    </Section>
  );
}

function AmenitiesSection({ d, setAmenity, compact }: { d: PlacesFilterState; setAmenity: (id: string, v: AmenityImportance | null) => void; compact: boolean }) {
  const rows = (ids: string[]) => ids.map((id) => (
    <TriState key={id} name={getPlacesAmenity(id)?.label ?? id} value={d.amenities[id]} onChange={(v) => setAmenity(id, v)} compact={compact} />
  ));
  return (
    <Section title="Amenities">
      <View style={st.legend}>
        <View style={st.legendItem}><View style={[st.legendKey, st.legendOff]} /><Text style={st.legendText}>Any</Text></View>
        <View style={st.legendItem}><View style={[st.legendKey, st.legendNice]}><Text style={{ fontSize: 14, fontWeight: '800' }}>★</Text></View><Text style={st.legendText}>Nice-to-have</Text></View>
        <View style={st.legendItem}><View style={[st.legendKey, st.legendMust]}><Text style={{ fontSize: 14, fontWeight: '800', color: '#fff' }}>✓</Text></View><Text style={st.legendText}>Must-have</Text></View>
        <Text style={st.legendNote}>Must-have hides places without it. Nice-to-have only moves places up the list.</Text>
      </View>
      <Sub>In the unit</Sub>
      <View>{rows(UNIT_ROWS)}</View>
      <Sub>In the building</Sub>
      <View>{rows(BUILDING_ROWS)}</View>
    </Section>
  );
}

export function AllSections({ d, patch, setAmenity, compact, hasCommute }: { d: PlacesFilterState; patch: Patch; setAmenity: (id: string, v: AmenityImportance | null) => void; compact: boolean; hasCommute: boolean }) {
  return (
    <>
      <NeighborhoodsSection d={d} patch={patch} />
      <PriceSection d={d} patch={patch} />
      <BedsSection d={d} patch={patch} />
      <PetsSection d={d} patch={patch} />
      <RoomTypeSection d={d} patch={patch} />
      <MoveInSection d={d} patch={patch} />
      <LinesSection d={d} patch={patch} />
      <CommuteWalkSection d={d} patch={patch} hasCommute={hasCommute} />
      <LeaseSection d={d} patch={patch} />
      <KeywordSection d={d} patch={patch} />
      {HOST_FILTERS_ENABLED ? <HostSection d={d} patch={patch} /> : null}
      <AmenitiesSection d={d} setAmenity={setAmenity} compact={compact} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Live count for a draft
// ---------------------------------------------------------------------------------------------

export function useDraftCount(draft: PlacesFilterState, enabled: boolean, excludeHostId?: string | null, override?: (d: PlacesFilterState) => Promise<number> | number) {
  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const key = placesFiltersKey(draft);
  useEffect(() => {
    if (!enabled) return;
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const n = override ? await override(draft) : (await countPlaces(draft, { excludeHostId: excludeHostId ?? null })).count;
        if (seq.current === my) setCount(n);
      } catch {
        if (seq.current === my) setCount(null);
      } finally {
        if (seq.current === my) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, excludeHostId]);
  return { count, loading };
}

function Footer({ draftCount, loading, resetDisabled, onReset, onShow, resetLabel = 'Reset', compactBtn }: {
  draftCount: number; loading: boolean; resetDisabled: boolean; onReset: () => void; onShow: () => void; resetLabel?: string; compactBtn?: boolean;
}) {
  const zero = !loading && draftCount === 0;
  return (
    <View style={[st.foot, compactBtn && { justifyContent: 'space-between' }]}>
      <Pressable onPress={resetDisabled ? undefined : onReset} disabled={resetDisabled} accessibilityRole="button" accessibilityState={{ disabled: resetDisabled }} style={st.reset} testID="places-filters-reset">
        <Text style={[st.resetText, resetDisabled && st.resetOff]}>{resetLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onShow}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        {...({ 'aria-live': 'polite', 'aria-busy': loading } as any)}
        style={[st.show, compactBtn && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 18, minHeight: 44 }, zero && st.showZero]}
        testID="places-filters-show"
      >
        {loading ? <ActivityIndicator size="small" color="#111111" /> : null}
        <Text style={[st.showText, compactBtn && { fontSize: 15, whiteSpace: 'nowrap' } as any]}>{loading ? 'Counting places…' : draftCount < 0 ? 'Show places' : showPlacesLabel(draftCount)}</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------------------------

export default function PlacesFiltersPanel(props: PlacesFiltersPanelProps) {
  const { visible, surface, filters, onApply, onClose, excludeHostId, hasCommuteDestination = false, countOverride, onReset } = props;
  const insets = useSafeAreaInsets();
  const fullScrollRef = useRef<ScrollView>(null);
  const fitSectionRef = useRef<View>(null);
  useEffect(() => {
    if (!visible || !props.scrollToFitSection) return;
    const go = () => {
      const sc: any = fullScrollRef.current;
      const target: any = fitSectionRef.current;
      if (!sc) return;
      const node: any = Platform.OS === 'web' ? (typeof sc.getScrollableNode === 'function' ? sc.getScrollableNode() : sc) : null;
      if (node && target && typeof node.getBoundingClientRect === 'function' && typeof target.getBoundingClientRect === 'function') {
        node.scrollTop += target.getBoundingClientRect().top - node.getBoundingClientRect().top;
      } else {
        sc.scrollTo?.({ y: 0, animated: false });
      }
    };
    const t1 = setTimeout(go, 0);
    const t2 = setTimeout(go, 350);
    return () => { clearTimeout(t1); clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, props.scrollToFitSection]);
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState<PlacesFilterState>(() => sanitizePlacesFilters(filters));
  useEffect(() => { if (visible) setDraft(sanitizePlacesFilters(filters)); }, [visible, filters]);

  const patch: Patch = (p) => setDraft((cur) => sanitizePlacesFilters({ ...cur, ...p }));
  const setAmenity = (id: string, v: AmenityImportance | null) => setDraft((cur) => setAmenityImportance(cur, id, v));
  const draftCount = countActivePlacesFilters(draft);
  const { count, loading } = useDraftCount(draft, visible, excludeHostId, countOverride);

  const reset = () => { setDraft(resetPlacesFilters()); onReset?.(); };
  const show = () => { onApply(sanitizePlacesFilters(draft)); onClose(); };

  // Esc closes without applying (web).
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  if (!visible) return null;
  const fitTop = props.fitSection ? (
    <View ref={fitSectionRef} testID="places-filters-fit-section">
      <Section title="What matters to you">{props.fitSection}</Section>
    </View>
  ) : null;
  const desktop = surface === 'desktop';
  const pop = desktop ? (props.desktopPopover ?? 'more') : null;
  const title = draftCount > 0 ? 'Filters · ' + draftCount : 'Filters';
  const compact = surface === 'mobile' || width <= 390;

  const footer = <Footer draftCount={count ?? -1} loading={loading || count == null} resetDisabled={draftCount === 0} onReset={reset} onShow={show} />;

  if (desktop && pop && pop !== 'more') {
    const body = pop === 'areas' ? <NeighborhoodsSection d={draft} patch={patch} />
      : pop === 'price' ? <PriceSection d={draft} patch={patch} bare />
      : pop === 'beds' ? <BedsSection d={draft} patch={patch} bare />
      : pop === 'pets' ? <PetsSection d={draft} patch={patch} bare />
      : <MoveInSection d={draft} patch={patch} bare />;
    const resetLabel = pop === 'price' ? 'Reset price' : pop === 'beds' ? 'Reset beds' : pop === 'pets' ? 'Reset pets' : pop === 'movein' ? 'Reset move-in' : 'Reset areas';
    const resetThis = () => {
      if (pop === 'price') patch({ priceMin: null, priceMax: null });
      else if (pop === 'beds') patch({ beds: [], bathsMin: null });
      else if (pop === 'pets') patch({ petsOk: false, pets: [] });
      else if (pop === 'movein') patch({ moveInBy: null });
      else patch({ neighborhoods: [] });
    };
    const popActive = pop === 'price' ? draft.priceMin != null || draft.priceMax != null
      : pop === 'beds' ? draft.beds.length > 0 || draft.bathsMin != null
      : pop === 'pets' ? draft.petsOk || draft.pets.length > 0
      : pop === 'movein' ? !!draft.moveInBy
      : draft.neighborhoods.length > 0;
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={st.popScrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={[st.pop, props.popoverAnchor ? { top: props.popoverAnchor.top, left: props.popoverAnchor.left } : null]} accessibilityRole={'dialog' as any} {...({ 'aria-modal': false } as any)} accessibilityLabel={pop === 'areas' ? 'Neighborhoods' : 'Filters'}>
          <View style={st.popBody}>
            {pop !== 'areas' ? <Text style={st.secTitle} accessibilityRole="header">{pop === 'price' ? 'Price' : pop === 'beds' ? 'Beds and baths' : pop === 'pets' ? 'Pets' : 'Move-in'}</Text> : null}
            {pop === 'price' ? <Text style={st.help}>Monthly rent.</Text> : null}
            <View style={{ marginTop: pop !== 'areas' ? 10 : 0 }}>{body}</View>
          </View>
          <Footer compactBtn draftCount={count ?? -1} loading={loading || count == null} resetDisabled={!popActive} onReset={resetThis} onShow={show} resetLabel={resetLabel} />
        </View>
      </Modal>
    );
  }

  if (desktop) {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close filters" />
        <View style={st.side} accessibilityRole={'dialog' as any} accessibilityViewIsModal {...({ 'aria-modal': true } as any)} accessibilityLabel="Filters" testID="places-filters-side-panel">
          <View style={st.head}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" style={st.iconbtn}><Text style={st.iconbtnText}>×</Text></Pressable>
            <Text style={st.headTitle}>{title.replace('Filters', 'More filters')}</Text>
            <View style={{ width: 44 }} />
          </View>
          <ScrollView ref={fullScrollRef} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
            {fitTop}
            <AllSections d={draft} patch={patch} setAmenity={setAmenity} compact={false} hasCommute={hasCommuteDestination} />
          </ScrollView>
          {footer}
        </View>
      </Modal>
    );
  }

  const topInset = surface === 'ios' ? Math.max(insets.top, 0) : surface === 'android' ? Math.max(insets.top, 0) : 0;
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[st.sheet, { paddingTop: topInset }]} accessibilityRole={'dialog' as any} accessibilityViewIsModal {...({ 'aria-modal': true } as any)} accessibilityLabel="Filters" testID="places-filters-sheet">
        <View style={st.head}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" style={st.iconbtn}><Text style={st.iconbtnText}>×</Text></Pressable>
          <Text style={st.headTitle}>{title}</Text>
          <View style={{ width: 44 }} />
        </View>
        <ScrollView ref={fullScrollRef} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled">
          {fitTop}
          <AllSections d={draft} patch={patch} setAmenity={setAmenity} compact={compact} hasCommute={hasCommuteDestination} />
        </ScrollView>
        {footer}
        {surface === 'ios' ? <View style={{ height: Math.max(insets.bottom, 34), backgroundColor: '#fff' }} /> : null}
        {surface === 'android' ? <View style={{ height: Math.max(insets.bottom, 24), backgroundColor: '#fff' }} /> : null}
        {surface === 'mobile' ? <View style={{ height: insets.bottom, backgroundColor: '#fff' }} /> : null}
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Feed pieces: applied chips and zero state (normal flow, never sticky)
// ---------------------------------------------------------------------------------------------

export function PlacesAppliedChips({ filters, onChange, onClearAll }: { filters: PlacesFilterState; onChange: (next: PlacesFilterState) => void; onClearAll: () => void }) {
  const chips = placesFilterChips(filters);
  if (!chips.length) return null;
  return (
    <View style={st.applied} testID="places-applied-chips">
      {chips.map((c) => (
        <View key={c.key} style={[st.achip, c.kind === 'must' && st.achipMust, c.kind === 'nice' && st.achipNice]}>
          <Text style={[st.achipText, c.kind === 'must' && { color: '#FFFFFF' }]}>{c.label}</Text>
          <Pressable
            onPress={() => onChange(c.clear(filters))}
            accessibilityRole="button"
            accessibilityLabel={'Remove filter: ' + c.label.replace(' · Must', ', must-have').replace(' · Nice', ', nice-to-have')}
            style={st.achipX}
          >
            <Text style={[{ fontSize: 16, color: '#111111' }, c.kind === 'must' && { color: '#FFFFFF' }]}>×</Text>
          </Pressable>
        </View>
      ))}
      <Pressable onPress={onClearAll} accessibilityRole="button" style={st.moreLink}><Text style={st.lnk}>Clear all</Text></Pressable>
    </View>
  );
}

export function PlacesZeroResults({ filters, onRemoveMustHaves, onClearAll }: { filters: PlacesFilterState; onRemoveMustHaves: () => void; onClearAll: () => void }) {
  const hasMust = Object.values(filters.amenities).includes('must');
  return (
    <View style={st.zero} testID="places-zero-results">
      <Text style={st.zeroTitle} accessibilityRole="header">No places match</Text>
      <Text style={st.zeroText}>
        {hasMust
          ? 'Your must-have amenities are limiting results the most. Remove them first, or clear all filters.'
          : 'Try removing a filter or searching a nearby area.'}
      </Text>
      <View style={st.zeroActs}>
        {hasMust ? (
          <Pressable onPress={onRemoveMustHaves} accessibilityRole="button" style={[st.zeroBtn, { backgroundColor: '#111111' }]}>
            <Text style={[st.zeroBtnText, { color: '#FFFFFF' }]}>Remove must-have amenities</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onClearAll} accessibilityRole="button" style={[st.zeroBtn, { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#111111' }]}>
          <Text style={st.zeroBtnText}>{hasMust ? 'Clear all filters' : 'Clear filters'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function niceToHaveCardLabel(n: number, chosen: number): string | null {
  if (!chosen || n <= 0) return null;
  return 'Has ' + n + ' of your nice-to-have' + (chosen === 1 ? '' : 's');
}


// ---------------------------------------------------------------------------------------------
// Desktop quick-filter row (Designer spec section 10): Areas, Price, Beds/Baths, Pets, Move-in, More filters.
// Lives in the feed flow and scrolls away with it (never sticky).
// ---------------------------------------------------------------------------------------------

export type QuickAnchor = { top: number; left: number };

function money0(n: number) { return '$' + n.toLocaleString('en-US'); }

export function desktopQuickLabels(raw: PlacesFilterState): Record<DesktopPopover, { label: string; on: boolean }> {
  const s = sanitizePlacesFilters(raw);
  const areas = s.neighborhoods.length ? 'Areas · ' + s.neighborhoods.length : 'Neighborhood';
  let price = 'Price';
  if (s.priceMin != null && s.priceMax != null) price = money0(s.priceMin) + ' – ' + money0(s.priceMax);
  else if (s.priceMax != null) price = 'Up to ' + money0(s.priceMax);
  else if (s.priceMin != null) price = money0(s.priceMin) + '+';
  const bedsOn = s.beds.length > 0 || s.bathsMin != null;
  const bedBits: string[] = [];
  if (s.beds.length) bedBits.push(s.beds[0] === 0 ? 'Studio' : s.beds[0] + (s.beds[0] >= 4 ? '+' : '') + ' bed');
  if (s.bathsMin != null) bedBits.push(s.bathsMin + '+ bath');
  const moveIn = s.moveInBy ? (s.moveInBy <= isoLocal(new Date()) ? 'Available now' : 'By ' + shortDate(s.moveInBy)) : 'Move-in';
  const more = countActivePlacesFilters(s);
  return {
    areas: { label: areas, on: s.neighborhoods.length > 0 },
    price: { label: price, on: s.priceMin != null || s.priceMax != null },
    beds: { label: bedsOn ? bedBits.join(' · ') : 'Beds/Baths', on: bedsOn },
    pets: { label: s.petsOk || s.pets.length ? 'Pets · OK' : 'Pets', on: s.petsOk || s.pets.length > 0 },
    movein: { label: moveIn, on: !!s.moveInBy },
    more: { label: more > 0 ? 'More filters · ' + more : 'More filters', on: more > 0 },
  };
}

export function PlacesDesktopQuickRow({ filters, openPopover, onOpen }: {
  filters: PlacesFilterState;
  openPopover: DesktopPopover | null;
  onOpen: (which: DesktopPopover, anchor: QuickAnchor | null) => void;
}) {
  const labels = desktopQuickLabels(filters);
  const rowRef = useRef<View>(null);
  const chipRefs = useRef<Partial<Record<DesktopPopover, any>>>({});
  const press = (which: DesktopPopover) => {
    const row: any = rowRef.current;
    const chip: any = chipRefs.current[which];
    if (row && typeof row.measureInWindow === 'function' && chip && typeof chip.measureInWindow === 'function') {
      row.measureInWindow((_rx: number, ry: number, _rw: number, rh: number) => {
        chip.measureInWindow((cx: number) => {
          const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
          const w = which === 'more' ? 0 : 380;
          onOpen(which, { top: ry + rh + 6, left: Math.max(16, Math.min(cx, vw - w - 16)) });
        });
      });
    } else onOpen(which, null);
  };
  const order: DesktopPopover[] = ['areas', 'price', 'beds', 'pets', 'movein'];
  return (
    <View ref={rowRef} style={qs.row} testID="places-desktop-quick-row">
      {order.map((k) => {
        const on = labels[k].on || openPopover === k;
        return (
          <Pressable
            key={k}
            ref={(el: any) => { chipRefs.current[k] = el; }}
            onPress={() => press(k)}
            accessibilityRole="button"
            {...({ 'aria-haspopup': 'dialog', 'aria-expanded': openPopover === k } as any)}
            style={[qs.qchip, on && qs.qchipOn]}
            testID={'places-quick-' + k}
          >
            <Text style={[qs.qchipText, on && qs.qchipTextOn]}>{labels[k].label}</Text>
            <Text style={[qs.qchipText, on && qs.qchipTextOn]} aria-hidden>▾</Text>
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => press('more')}
        accessibilityRole="button"
        {...({ 'aria-haspopup': 'dialog' } as any)}
        style={qs.fpill}
        testID="places-quick-more"
      >
        <Text style={qs.fpillText}>{labels.more.label}</Text>
      </Pressable>
    </View>
  );
}

const qs = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 4, paddingHorizontal: 24, paddingBottom: 8 },
  qchip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', flexDirection: 'row', alignItems: 'center', gap: 6 },
  qchipOn: { backgroundColor: '#111111', borderColor: '#111111' },
  qchipText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  qchipTextOn: { color: '#FFFFFF', fontWeight: '700' },
  fpill: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#111111', flexDirection: 'row', alignItems: 'center', gap: 6 },
  fpillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});

const st = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#FFFFFF' },
  head: { height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: K.hairline },
  headTitle: { ...DISPLAY_FONT, fontSize: 20, fontWeight: '800', color: K.ink },
  iconbtn: { width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  iconbtnText: { fontSize: 22, color: K.ink },
  sec: { paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: K.hairline },
  secTitle: { ...(filtersD3.sectionTitle as any), marginBottom: 4 },
  help: { marginBottom: 12, fontSize: 14, color: K.muted, lineHeight: 20 },
  sub: { fontSize: 14, fontWeight: '700', color: K.ink, marginTop: 14, marginBottom: 8 },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: { ...(filtersD3.option as any) },
  optOn: { ...(filtersD3.optionOn as any) },
  optText: { ...(filtersD3.optionText as any) },
  optTextOn: { ...(filtersD3.optionTextOn as any) },
  sf: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.18)', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, marginBottom: 10, backgroundColor: '#fff' },
  sfInput: { flex: 1, minWidth: 0, alignSelf: 'stretch', fontSize: 16, color: K.ink, padding: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) },
  moreLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 4, marginTop: 6 },
  lnk: { minHeight: 44, color: K.link, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline', paddingTop: 12 },
  vals: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' },
  pf: { flex: 1, minWidth: 0, gap: 4 },
  pl: { fontSize: 14, fontWeight: '600', color: K.muted },
  inp: { height: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,0.24)', borderRadius: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, backgroundColor: '#fff', gap: 2 },
  inpFocus: { borderWidth: 2, borderColor: K.ink, paddingHorizontal: 11 },
  inpText: { fontSize: 16, fontWeight: '500', color: K.ink },
  dash: { height: 48, lineHeight: 48, color: K.muted, fontSize: 16 },
  slider: { position: 'relative', height: 44, marginTop: 14, marginHorizontal: 14 },
  track: { position: 'absolute', left: 0, right: 0, top: 20, height: 4, borderRadius: 2, backgroundColor: K.track },
  fill: { position: 'absolute', top: 20, height: 4, borderRadius: 2, backgroundColor: K.ink },
  thumb: { position: 'absolute', top: 8, width: 28, height: 28, marginLeft: -14, borderRadius: 14, backgroundColor: '#fff', borderWidth: 2, borderColor: K.ink },
  lines: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lineWrap: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  lineOuterRing: { position: 'absolute', width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: K.ink },
  line: { ...(filtersD3.lineBadge as any) },
  lineOn: { ...(filtersD3.lineBadgeOn as any) },
  lineText: { ...(filtersD3.lineText as any) },
  lineTextOn: { ...(filtersD3.lineTextOn as any) },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, columnGap: 14, alignItems: 'center', backgroundColor: K.canvas, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginTop: 10, marginBottom: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontSize: 14, fontWeight: '600', color: K.ink },
  legendKey: { width: 22, height: 22, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  legendOff: { backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(17,17,17,0.3)' },
  legendNice: { backgroundColor: '#fff', borderWidth: 2, borderColor: K.ink },
  legendMust: { backgroundColor: K.ink },
  legendNote: { flexBasis: '100%', color: K.muted, fontSize: 14, lineHeight: 20 },
  arow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 56, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.06)' },
  arowName: { fontSize: 15, fontWeight: '500', color: K.ink, flex: 1, minWidth: 0 },
  tri: { ...(filtersD3.triTrack as any), flexShrink: 0 },
  sg: { ...(filtersD3.triSegment as any), paddingHorizontal: 8 },
  sgAnyOn: { ...(filtersD3.triAnyOn as any) },
  sgNiceOn: { ...(filtersD3.triNiceOn as any) },
  sgMustOn: { ...(filtersD3.triMustOn as any) },
  sgText: { ...(filtersD3.triText as any) },
  sgMustTextOn: { ...(filtersD3.triMustTextOn as any) },
  foot: { ...(filtersD3.footer as any), paddingBottom: 12 },
  reset: { ...(filtersD3.reset as any), alignItems: 'center' },
  resetText: { ...(filtersD3.resetText as any) },
  resetOff: { color: K.muted, textDecorationLine: 'none' },
  show: { ...(filtersD3.show as any), flexDirection: 'row', gap: 8 },
  showZero: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: K.ink },
  showText: { ...(filtersD3.showText as any) },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,17,17,0.45)' },
  side: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 460, maxWidth: '100%', backgroundColor: '#fff', ...(Platform.OS === 'web' ? ({ boxShadow: '-8px 0 28px rgba(17,17,17,0.16)' } as any) : {}) },
  popScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'transparent' },
  pop: { position: 'absolute', top: 200, left: 24, width: 380, backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(17,17,17,0.10)', borderRadius: 16, ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 28px rgba(17,17,17,0.16)' } as any) : {}) },
  popBody: { paddingTop: 16, paddingHorizontal: 18, paddingBottom: 6 },
  applied: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 4, paddingHorizontal: 16, paddingBottom: 8 },
  achip: { ...(filtersD3.appliedChip as any) },
  achipMust: { backgroundColor: K.ink, borderColor: K.ink },
  achipNice: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderStyle: 'dashed', borderColor: K.ink },
  achipText: { fontSize: 14, fontWeight: '700', color: K.ink },
  achipX: { ...(filtersD3.appliedChipRemove as any) },
  zero: { marginVertical: 8, marginHorizontal: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: K.hairline, borderRadius: 16, paddingVertical: 20, paddingHorizontal: 16, gap: 10, alignItems: 'flex-start' },
  zeroTitle: { ...DISPLAY_FONT, fontSize: 20, fontWeight: '800', color: K.ink },
  zeroText: { fontSize: 15, lineHeight: 22, color: K.ink },
  zeroActs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  zeroBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  zeroBtnText: { fontSize: 14, fontWeight: '700', color: K.ink },
});
