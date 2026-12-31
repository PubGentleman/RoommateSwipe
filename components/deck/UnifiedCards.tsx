import { useDeckFit, useDeckFitPart } from './DeckFit';
import { DeckMetaGenderContext } from './DeckCompactContext';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableProps } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as PrivateImages from '../PrivateImage';
import { DeckBookmark, DeckCardShell, DeckPhotoArrow, DeckViewFullProfile } from './SharedDeckCard';

export type DeckRole = 'host' | 'renter';
const font = Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter';
const heading = Platform.OS === 'web' ? "'Plus Jakarta Sans', Inter, system-ui, sans-serif" : undefined;

/** Optional face focal point, expressed as percentages of the photo (0–100). */
export type DeckPhotoFocus = { x: number; y: number };

function focusPercent(v: number | undefined, fallback: number) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : fallback;
}

function DeckPhoto({ uri, focus }: { uri: string; focus?: DeckPhotoFocus | null }) {
  const x = focusPercent(focus?.x, 50);
  const y = focusPercent(focus?.y, 25);
  const Image = PrivateImages.PrivateImage;
  return <Image source={{ uri }} contentFit="cover" contentPosition={{ left: (x + '%') as any, top: (y + '%') as any }} style={StyleSheet.absoluteFill} />;
}

export interface SharedCardCommon {
  role: DeckRole;
  onOpen: () => void;
  testID: string;
  nameTestID?: string;
  viewTestID?: string;
  /** Host-only listing fit. Ignored for renters. */
  fit?: string | null;
  /** Already gated gender line. On host views the caller supplies it only for a live-in top-fit listing. */
  gender?: React.ReactNode;
  match?: number | null;
  matchLabel?: string;
  moveIn?: string | null;
  location?: string | null;
  bio?: string | null;
  tags?: string[];
  budget?: string | null;
  bookmark?: {
    saved: boolean;
    onToggle: () => void;
    reducedMotion: boolean;
    testID: string;
  };
  extras?: React.ReactNode;
  photoBadge?: React.ReactNode;
  stacked?: number;
  swipeX?: any;
  cardProps?: Partial<Pick<PressableProps, 'accessibilityActions' | 'onAccessibilityAction'>>;
}

export interface RoommateCardProps extends SharedCardCommon {
  firstName: string;
  initials?: string;
  photos: string[];
  photoFocus?: Record<string, DeckPhotoFocus>;
  photoIndex?: number;
  onPhotoIndexChange?: (index: number) => void;
  idChecked?: boolean;
  /** Rendered only when role is renter. */
  renterDetails?: { age?: string | number | null; occupation?: string | null; gender?: string | null; zodiac?: string | null };
}

export interface SharedGroupMember {
  id: string;
  firstName: string;
  photo?: string | null;
  initials?: string;
  focus?: DeckPhotoFocus | null;
}

export interface GroupCardProps extends SharedCardCommon {
  name: string;
  members: SharedGroupMember[];
  openSpots?: number;
  /**
   * Batch 5 (renter groups) list presentation of the same shared Group card, as drawn in
   * redesign-sweep-1231/batch-5 (`.g-card`): initials stack, status badge, chips, optional actions,
   * and the 44px footer row. Omit for the swipe-deck card.
   */
  list?: GroupCardListProps;
}

export interface GroupCardListMember {
  id: string;
  initials: string;
}

export interface GroupCardListProps {
  /** Muted line under the group name, e.g. "Move-in Sep 1 · 3BR target". */
  subtitle?: string | null;
  /** Top-right tint badge, e.g. "Active group", "Open group", "Admin", "Joined". */
  badge?: string | null;
  members: GroupCardListMember[];
  /** e.g. "2 of 3 filled · 1 spot open". */
  filledLabel?: string | null;
  chips?: (string | null | undefined)[];
  /** Optional button row (Group chat / Invite, Request to join, ...). */
  actions?: React.ReactNode;
  /** Footer row label. Defaults to "View group". */
  footerLabel?: string;
  onFooter?: () => void;
}

const LIST_AVATAR_TONES = [
  { backgroundColor: '#FFF1EF', borderColor: 'rgba(255,90,74,0.3)' },
  { backgroundColor: '#E9EDF5', borderColor: 'rgba(17,17,17,0.12)' },
  { backgroundColor: '#E8F6EE', borderColor: 'rgba(20,108,60,0.2)' },
];

function GroupCardList({ p, list }: { p: GroupCardProps; list: GroupCardListProps }) {
  const chips = (list.chips || []).filter((c): c is string => !!c && String(c).trim().length > 0);
  const footerLabel = list.footerLabel || 'View group';
  const onFooter = list.onFooter || p.onOpen;
  return (
    <View style={lst.card} testID={p.testID}>
      <Pressable onPress={p.onOpen} accessibilityRole="button" accessibilityLabel={'View group ' + p.name} style={lst.body} testID={p.testID + '-body'}>
        <View style={lst.top}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={lst.name} testID={p.nameTestID}>{p.name}</Text>
            {list.subtitle ? <Text style={lst.subtitle}>{list.subtitle}</Text> : null}
          </View>
          {list.badge ? <View style={lst.badge}><Text style={lst.badgeText}>{list.badge}</Text></View> : null}
        </View>
        <View style={lst.membersRow}>
          <View style={lst.stack}>
            {list.members.slice(0, 4).map((m, i) => (
              <View key={m.id || String(i)} style={[lst.avatar, LIST_AVATAR_TONES[i % 3], i > 0 && { marginLeft: -8 }]}>
                <Text style={lst.avatarText}>{m.initials}</Text>
              </View>
            ))}
          </View>
          {list.filledLabel ? <Text style={lst.filled}>{list.filledLabel}</Text> : null}
        </View>
        {chips.length ? (
          <View style={lst.chips}>
            {chips.map((c, i) => <View key={i + c} style={lst.chip}><Text style={lst.chipText}>{c}</Text></View>)}
          </View>
        ) : null}
      </Pressable>
      {list.actions ? <View style={lst.actions}>{list.actions}</View> : null}
      <Pressable onPress={onFooter} accessibilityRole="button" accessibilityLabel={footerLabel} style={lst.footer} testID={p.viewTestID || p.testID + '-footer'}>
        <Text style={lst.footerText}>{footerLabel}</Text>
        <Text style={lst.footerChevron}>›</Text>
      </Pressable>
    </View>
  );
}

const lst = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, overflow: 'hidden' },
  body: { padding: 16, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  name: { fontFamily: heading, fontSize: 18, lineHeight: 23, fontWeight: '700', color: '#111111' },
  subtitle: { fontFamily: font, fontSize: 14, lineHeight: 20, color: '#5F6368', marginTop: 2 },
  badge: { minHeight: 28, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#FFF1EF', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  badgeText: { fontFamily: font, fontSize: 14, fontWeight: '600', color: '#111111' },
  membersRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  stack: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 36, height: 36, borderRadius: 999, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: heading, fontSize: 14, fontWeight: '700', color: '#111111' },
  filled: { fontFamily: font, fontSize: 14, fontWeight: '600', color: '#4B5563' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 28, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#F2F3F5', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: font, fontSize: 14, fontWeight: '600', color: '#111111' },
  actions: { paddingHorizontal: 16, paddingBottom: 16 },
  footer: { minHeight: 44, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footerText: { fontFamily: font, fontSize: 14, fontWeight: '600', color: '#C62F28' },
  footerChevron: { fontFamily: font, fontSize: 18, fontWeight: '600', color: '#C62F28' },
});

export function SharedFitStrip({ role, fit, testID }: { role: DeckRole; fit?: string | null; testID?: string }) {
  const compact = useDeckFit()?.compact ?? 0;
  if (role !== 'host' || !fit) return null;
  return (
    <View style={[st.fit, compact >= 1 && { paddingVertical: compact >= 3 ? 0 : 2, paddingHorizontal: 10 }]} testID={testID}>
      <View style={st.dot} />
      <Text style={st.fitText} numberOfLines={compact > 0 ? 1 : 2}>{fit}</Text>
    </View>
  );
}

function usePhotoAspect() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 1024 ? 4 / 3 : 4 / 5;
}

function usePhotoLayout() {
  const aspectRatio = usePhotoAspect();
  const { fit: deckFit, ref: photoRef } = useDeckFitPart('photo');
  const [height, setHeight] = useState<number | undefined>(undefined);
  const onLayout = (e: any) => {
    const next = e.nativeEvent.layout.height;
    setHeight((prev) => prev === next ? prev : next);
  };
  const fitted = deckFit?.photoHeight;
  const photoStyle = fitted != null ? { aspectRatio: undefined, height: fitted } : { aspectRatio };
  const layout = (e: any) => { onLayout(e); deckFit?.schedule(); };
  return { aspectRatio, height: fitted ?? height, onLayout: layout, photoRef, photoStyle };
}

function OneRowTags({ tags }: { tags: string[] }) {
  const [container, setContainer] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const key = tags.join('\u0000');
  const measure = (id: string) => (e: any) => {
    const w = Math.ceil(e.nativeEvent.layout.width);
    setWidths((prev) => prev[id] === w ? prev : { ...prev, [id]: w });
  };
  const measured = container > 0 && tags.every((_, i) => widths[key + ':' + i] != null);
  let count = tags.length;
  if (measured) {
    let total = 0;
    count = 0;
    for (let i = 0; i < tags.length; i++) {
      total += widths[key + ':' + i] + (i > 0 ? 6 : 0);
      const remaining = tags.length - i - 1;
      const more = remaining > 0 ? (widths['more:' + remaining] ?? 42) + 6 : 0;
      if (total + more <= container) count = i + 1;
      else break;
    }
  }
  // Before measurement, keep a full row clipped to one line; never wrap into a second row.
  const hidden = tags.length - count;
  return (
    <View style={[st.tags, { flexWrap: 'nowrap', overflow: 'hidden', position: 'relative' }]} testID="deck-card-tags"
      onLayout={(e) => { const w = Math.floor(e.nativeEvent.layout.width); setContainer((p) => p === w ? p : w); }}>
      {(measured ? tags.slice(0, count) : tags).map((t, i) => (
        <View key={i + t} style={[st.tag, { flexShrink: 0 }]}><Text style={st.tagText} numberOfLines={1}>{t}</Text></View>
      ))}
      {measured && hidden > 0 ? (
        <View style={[st.tag, { flexShrink: 0 }]} testID="deck-card-tags-more" accessibilityLabel={hidden + ' more tags'}>
          <Text style={st.tagText}>{'+' + hidden}</Text>
        </View>
      ) : null}
      <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', top: 0, left: 0, width: 2000, opacity: 0, flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, flexDirection: 'row', gap: 6 }}>
          {tags.map((t, i) => (
            <View key={'m' + i + t} style={[st.tag, { flexShrink: 0 }]} onLayout={measure(key + ':' + i)}>
              <Text style={st.tagText} numberOfLines={1}>{t}</Text>
            </View>
          ))}
        </View>
        {tags.map((_, i) => (
          <View key={'n' + i} style={[st.tag, { position: 'absolute', left: 0, top: 0 }]} onLayout={measure('more:' + (i + 1))}>
            <Text style={st.tagText}>{'+' + (i + 1)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function first(name: string) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

function CardDetails(p: SharedCardCommon & {
  title: string;
  side?: React.ReactNode;
  personal?: string;
  group?: boolean;
  groupGender?: React.ReactNode;
}) {
  const gender = p.group ? p.groupGender : p.gender;
  const { width } = useWindowDimensions();
  const narrowCard = width < 360;
  const deckFit = useDeckFit();
  const mobile = !!deckFit && !deckFit.desktop;
  const compact = deckFit?.compact ?? 0;
  const viewportHeight = deckFit?.viewportHeight ?? 844;
  const showDetails = !mobile || (viewportHeight >= 800 && compact < 2);
  const moveIn = p.moveIn ? (/^move-in/i.test(p.moveIn) ? p.moveIn : 'Move-in ' + p.moveIn) : '';
  const tight = mobile && (compact >= 1 || viewportHeight < 800);
  const tightest = mobile && compact >= 3;
  const metaStyle = mobile ? {
    fontSize: narrowCard ? 12 : 13,
    lineHeight: tightest ? 16 : 18,
    includeFontPadding: false,
  } : null;
  const renterGroupMeta = mobile && !!p.group && p.role === 'renter' && viewportHeight >= 667 && viewportHeight < 800;
  const separator = <Text style={[st.metaText, metaStyle, renterGroupMeta && { fontSize: 14, lineHeight: 18 }, { color: '#5F6368' }]} aria-hidden>·</Text>;

  if (mobile) {
    return (
      <>
        {compact >= 4 ? null : <SharedFitStrip role={p.role} fit={p.fit} testID={p.testID + '-fit'} />}
        <View style={[st.body, tight && { paddingTop: tightest ? 3 : 6, paddingBottom: tightest ? 2 : 4, gap: tightest ? 1 : 3 }, p.group && { paddingHorizontal: narrowCard ? 6 : 8 }]}>
          <View style={[st.head, { flexWrap: 'nowrap', gap: 6 }]}>
            <View style={[st.nameWrap, { flex: 1, minWidth: 0, flexWrap: 'nowrap' }]}>
              <Text style={[st.name, { flexShrink: 1 }, narrowCard && { fontSize: 18 }, tight && { fontSize: narrowCard ? 18 : 20, lineHeight: narrowCard ? 21 : 24 }, tightest && { lineHeight: 20 }]}
                numberOfLines={p.group ? 2 : 1} testID={p.nameTestID}>{p.title}</Text>
            </View>
            {p.budget ? (
              <Text style={[st.budget, narrowCard && { fontSize: 14 }, { flexShrink: 0, maxWidth: '100%' }, Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as any) : null]}
                testID={p.testID + '-price'}>{p.budget}</Text>
            ) : null}
          </View>
          <View style={[st.meta, { flexWrap: renterGroupMeta ? 'wrap' : 'nowrap', columnGap: p.group ? (narrowCard ? 2 : 3) : 5, rowGap: 0, minWidth: 0 }]} testID={p.testID + '-meta'}>
            <DeckMetaGenderContext.Provider value={!!(moveIn || p.location)}>{gender}</DeckMetaGenderContext.Provider>
            {moveIn ? (p.group ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 1, minWidth: 0 }} accessible accessibilityLabel={moveIn}>
                <Feather name="calendar" size={narrowCard ? 11 : 12} color="#4B5563" />
                <Text style={[st.metaText, metaStyle, { fontSize: renterGroupMeta ? 14 : narrowCard ? 11 : 12, flexShrink: 1 }, renterGroupMeta && { lineHeight: 18 }]} numberOfLines={renterGroupMeta ? 2 : 1}>
                  {moveIn.replace(/^move-in\s*/i, '').replace(/^([A-Za-z]{3,9}\s+\d{1,2}),?\s+\d{4}$/, '$1')}
                </Text>
              </View>
            ) : <Text style={[st.metaText, metaStyle, { flexShrink: 1 }]} numberOfLines={1}>{moveIn}</Text>) : null}
            {moveIn && p.location ? separator : null}
            {p.location ? <Text style={[st.metaText, metaStyle, p.group && { fontSize: renterGroupMeta ? 14 : narrowCard ? 11 : 12 }, renterGroupMeta && { lineHeight: 18, maxWidth: '100%' }, { flexShrink: 0.1, minWidth: 0 }]} numberOfLines={renterGroupMeta ? 2 : 1} testID={p.testID + '-area'}>{p.location}</Text> : null}
            {mobile && React.isValidElement(p.side) ? React.cloneElement(p.side as React.ReactElement<any>, {
              style: [st.spot, { flexShrink: 0, paddingHorizontal: narrowCard ? 4 : 6 }],
              children: React.isValidElement((p.side as any).props.children)
                ? React.cloneElement((p.side as any).props.children, { style: [st.openText, { fontSize: renterGroupMeta ? 14 : narrowCard ? 11 : 12, lineHeight: renterGroupMeta ? 18 : 16 }] })
                : (p.side as any).props.children,
            }) : p.side}
          </View>
          {p.bio && showDetails ? <Text style={st.bio} numberOfLines={1}>{p.bio}</Text> : null}
          {p.tags && p.tags.length > 0 && showDetails ? <OneRowTags tags={p.tags.filter(Boolean)} /> : null}
        </View>
        <View style={{ marginHorizontal: 0 }}>
          <DeckViewFullProfile inset testID={p.viewTestID} label={p.group ? 'View group' : 'View full profile'} />
        </View>
      </>
    );
  }

  return (
    <>
      <SharedFitStrip role={p.role} fit={p.fit} testID={p.testID + '-fit'} />
      <View style={[st.body, deckFit?.desktop && compact >= 2 && { paddingTop: 6, paddingBottom: 3, gap: 3 }]}>
        <View style={[st.head, { flexWrap: 'nowrap' }]}>
          <View style={[st.nameWrap, { flex: 1, minWidth: 0 }]}>
            <Text style={[st.name, narrowCard && { fontSize: 20 }]} numberOfLines={2} testID={p.nameTestID}>{p.title}</Text>
          </View>
          {p.budget ? <Text style={[st.budget, narrowCard && { fontSize: 15 }, { flexShrink: 0 }]} testID={p.testID + '-price'}>{p.budget}</Text> : null}
        </View>
        <View style={[st.meta, { flexWrap: deckFit?.desktop ? 'wrap' : 'nowrap', columnGap: deckFit?.desktop ? 8 : 8, rowGap: 2 }]} testID={p.testID + '-meta'}>
          {gender}
          {p.personal ? <Text style={st.metaText}>{p.personal}</Text> : null}
          {moveIn ? (
            <View style={st.metaItem}><Feather name="calendar" size={15} color="#5F6368" /><Text style={st.metaText}>{moveIn}</Text></View>
          ) : null}
          {p.location ? (
            <View style={st.metaItem}><Feather name="map-pin" size={15} color="#5F6368" /><Text style={[st.metaText, { flexShrink: 1 }]}>{p.location}</Text></View>
          ) : null}
          {p.side}
        </View>
        {p.bio && !(deckFit?.desktop && compact >= 3) ? <Text style={st.bio} numberOfLines={deckFit?.desktop && compact >= 1 ? 1 : 2}>{p.bio}</Text> : null}
        {p.tags && p.tags.length > 0 && !(deckFit?.desktop && compact >= 3) ? (
          deckFit?.desktop && compact >= 1 ? <OneRowTags tags={p.tags.filter(Boolean)} /> : (
          <View style={st.tags}>
            {p.tags.slice(0, 8).map((t, i) => <View key={i + t} style={st.tag}><Text style={st.tagText}>{t}</Text></View>)}
          </View>)
        ) : null}
        {p.extras}
      </View>
      <View style={{ marginHorizontal: 0 }}>
        <DeckViewFullProfile inset testID={p.viewTestID} label={p.group ? 'View group' : 'View full profile'} />
      </View>
    </>
  );
}

function Top({ match, matchLabel, idChecked }: { match?: number | null; matchLabel?: string; idChecked?: boolean }) {
  const { width } = useWindowDimensions();
  const compact = useDeckFit()?.compact ?? 0;
  const narrow = width < 360;
  const numeric = matchLabel ? /^(\d+(?:\.\d+)?)%\s*(?:Listing fit|Pi Match|match)\b.*$/i.exec(matchLabel) : null;
  const score = numeric ? Math.round(Number(numeric[1])) + '% match' : matchLabel || (match != null && Number.isFinite(Number(match)) ? Math.round(Number(match)) + '% match' : '');
  return (
    <View pointerEvents="none" style={[st.top, compact > 0 && { top: 12 }]}>
      <View style={[st.topLeft, narrow && { flexWrap: 'nowrap', gap: 4 }]}>
        {score ? <View style={[st.pill, narrow && st.pillNarrow]}><Text style={st.score} numberOfLines={1}>{score}</Text></View> : null}
        {idChecked ? (
          <View style={[st.pill, narrow && st.pillNarrow]}>
            <Feather name="shield" size={14} color="#111111" />
            <Text style={[st.score, { fontWeight: '600' }]} numberOfLines={1}>ID checked</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Stack({ count, children }: { count?: number; children: React.ReactNode }) {
  const compact = useDeckFit()?.compact ?? 0;
  return (
    <View style={count ? { paddingBottom: compact > 0 ? 0 : 10, position: 'relative' } : { position: 'relative' }}>
      {count && count > 1 ? <View pointerEvents="none" style={[st.back, { left: 18, right: 18, bottom: 0, opacity: 0.7 }]} /> : null}
      {count ? <View pointerEvents="none" style={[st.back, { left: 9, right: 9, bottom: 7 }]} /> : null}
      {children}
    </View>
  );
}

function bookmarkNode(p: SharedCardCommon, name: string, group = false) {
  if (!p.bookmark) return null;
  return (
    <DeckBookmark
      firstName={name}
      saved={p.bookmark.saved}
      onToggle={p.bookmark.onToggle}
      reducedMotion={p.bookmark.reducedMotion}
      testID={p.bookmark.testID}
      labels={group ? { save: 'Save ' + name + ' to Shortlist', remove: 'Remove ' + name + ' from Shortlist' } : undefined}
    />
  );
}

export function RoommateCard(p: RoommateCardProps) {
  const [localIndex, setLocalIndex] = useState(0);
  const { aspectRatio, height, onLayout: onPhotoLayout, photoRef, photoStyle } = usePhotoLayout();
  const photos = (p.photos || []).filter(Boolean);
  useEffect(() => { setLocalIndex(0); }, [photos.join('|')]);
  const index = photos.length ? Math.min(Math.max(0, p.photoIndex ?? localIndex), photos.length - 1) : 0;
  const change = (next: number) => {
    if (p.onPhotoIndexChange) p.onPhotoIndexChange(next);
    else setLocalIndex(next);
  };
  const name = first(p.firstName);
  const details = p.role === 'renter' ? p.renterDetails : undefined;
  const personal = details
    ? [details.age, details.occupation, details.gender, details.zodiac].filter((v) => v !== null && v !== undefined && v !== '').join(' · ')
    : '';
  const previous = () => change(index > 0 ? index - 1 : photos.length - 1);
  const next = () => change((index + 1) % photos.length);
  return (
    <Stack count={p.stacked}>
      <DeckCardShell
        label={"Open " + name + "'s profile"}
        onOpen={p.onOpen}
        testID={p.testID}
        photoHeight={height} photoAspectRatio={aspectRatio}
        style={st.front}
        accessibilityActions={[
          { name: 'activate', label: 'Open profile' },
          ...(photos.length > 1 ? [{ name: 'previousPhoto', label: 'Previous photo' }, { name: 'nextPhoto', label: 'Next photo' }] : []),
          ...(p.bookmark ? [{ name: 'toggleShortlist', label: p.bookmark.saved ? 'Remove ' + name + ' from Shortlist' : 'Save ' + name + ' to Shortlist' }] : []),
        ]}
        onAccessibilityAction={(ev) => {
          const action = ev.nativeEvent.actionName;
          if (action === 'activate') p.onOpen();
          else if (action === 'previousPhoto') previous();
          else if (action === 'nextPhoto') next();
          else if (action === 'toggleShortlist') p.bookmark?.onToggle();
        }}
        bookmark={bookmarkNode(p, name)}
        photoOverlay={photos.length > 1 ? (
          <>
            <DeckPhotoArrow direction="previous" onPress={previous} />
            <DeckPhotoArrow direction="next" onPress={next} />
          </>
        ) : null}
      >
        <View ref={photoRef} collapsable={false} style={[st.photo, photoStyle]} onLayout={onPhotoLayout} testID={p.testID + '-photo'}>
          {photos[index] ? (
            <DeckPhoto uri={photos[index]} focus={p.photoFocus?.[photos[index]]} />
          ) : (
            <View style={[StyleSheet.absoluteFill, st.fallback]}>
              <Text style={st.initials}>{p.initials || name.slice(0, 1)}</Text>
            </View>
          )}
          {photos.length > 1 ? (
            <View pointerEvents="none" style={st.bars}>
              {photos.map((_, i) => <View key={i} style={[st.bar, i === index && { backgroundColor: '#FFFFFF' }]} />)}
            </View>
          ) : null}
          <Top match={p.match} matchLabel={p.matchLabel} idChecked={p.idChecked} />
          {p.photoBadge}
          {photos.length > 1 ? (
            <View pointerEvents="none" style={st.counter}><Text style={st.counterText}>{index + 1}/{photos.length}</Text></View>
          ) : null}
        </View>
        <CardDetails {...p} title={name} personal={personal} gender={p.role === 'host' ? p.gender : p.gender ?? null} />
      </DeckCardShell>
    </Stack>
  );
}

export function GroupCard(p: GroupCardProps) {
  if (p.list) return <GroupCardList p={p} list={p.list} />;
  const { aspectRatio, height, onLayout: onPhotoLayout, photoRef, photoStyle } = usePhotoLayout();
  const open = Math.max(0, p.openSpots || 0);
  const members = p.members.slice(0, open > 0 ? 2 : 3);
  return (
    <Stack count={p.stacked}>
      <DeckCardShell label={'View group ' + p.name} onOpen={p.onOpen} testID={p.testID} style={st.front}
        photoHeight={height} photoAspectRatio={aspectRatio} bookmark={bookmarkNode(p, p.name, true)}>
        <View ref={photoRef} collapsable={false} style={[st.photo, st.mosaic, photoStyle]} onLayout={onPhotoLayout} testID={p.testID + "-photo"}>
          {members.map((m) => (
            <View key={m.id} style={st.tile}>
              {m.photo ? <DeckPhoto uri={m.photo} focus={m.focus} /> : (
                <View style={[StyleSheet.absoluteFill, st.fallback]}>
                  <Text style={st.initials}>{m.initials || first(m.firstName).slice(0, 1)}</Text>
                </View>
              )}
              {m.firstName ? <View style={st.nameplate}><Text style={st.nameplateText} numberOfLines={1}>{first(m.firstName)}</Text></View> : null}
            </View>
          ))}
          {!members.length && !open ? <View style={[st.tile, st.fallback]}><Feather name="users" size={28} color="#111111" /></View> : null}
          {open > 0 ? (
            <View style={st.open}>
              <View style={st.plus}><Feather name="plus" size={18} color="#C62F28" /></View>
              <Text style={st.openText}>{open + (open === 1 ? ' spot open' : ' spots open')}</Text>
            </View>
          ) : null}
          <Top match={p.match} matchLabel={p.matchLabel} />
          {p.photoBadge}
        </View>
        <CardDetails {...p} title={p.name} group groupGender={p.gender}
          side={open > 0 ? <View style={[st.spot, { flexShrink: 0 }]}><Text style={st.openText}>{open + (open === 1 ? ' spot open' : ' spots open')}</Text></View> : null} />
      </DeckCardShell>
    </Stack>
  );
}

export function DeckHelperLine({ testID }: { testID?: string }) {
  const { fit, ref } = useDeckFitPart('helper');
  if (fit && !fit.desktop && fit.viewportHeight < 667) return null;
  return (
    <View ref={ref} collapsable={false} onLayout={fit?.schedule} style={[st.helper, fit?.desktop ? (fit.compact >= 2 ? { marginTop: 6 } : null) : fit ? { marginTop: fit.compact >= 3 ? 2 : 4 } : null]} testID={testID}
      {...(fit && Platform.OS === 'web' ? ({ dataSet: { deckHelper: 'true' } } as any) : {})}>
      <Feather name="lock" size={14} color="#5F6368" />
      <Text style={[st.helperText, fit && fit.viewportHeight < 800 ? { fontSize: 12, textAlign: 'center', flexShrink: 1 } : null]}>Likes stay private until they're mutual.</Text>
    </View>
  );
}

const st = StyleSheet.create({
  front: { zIndex: 3 },
  back: { position: 'absolute', height: 28, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', zIndex: 1 },
  photo: { width: '100%', position: 'relative', backgroundColor: '#E6E8EC', overflow: 'hidden' },
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1EF' },
  initials: { fontFamily: heading, fontSize: 32, fontWeight: '800', color: '#111111' },
  bars: { position: 'absolute', top: 6, left: 12, right: 60, flexDirection: 'row', gap: 6, zIndex: 3 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.5)' },
  top: { position: 'absolute', top: 16, left: 12, right: 64, zIndex: 3 },
  topLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  pill: { minHeight: 32, paddingHorizontal: 11, borderRadius: 999, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: 'rgba(17,17,17,0.10)' },
  pillNarrow: { minHeight: 28, paddingHorizontal: 8 },
  score: { fontFamily: font, fontSize: 14, fontWeight: '700', color: '#111111' },
  counter: { position: 'absolute', bottom: 10, right: 12, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.82)' },
  counterText: { fontFamily: font, fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  fit: { backgroundColor: '#FFF1EF', paddingVertical: 6, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.06)', flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF5A4A' },
  fitText: { flex: 1, fontFamily: font, fontSize: 14, fontWeight: '600', color: '#111111' },
  body: { paddingTop: 10, paddingHorizontal: 14, paddingBottom: 5, gap: 5 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  nameWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, flexWrap: 'wrap' },
  name: { fontFamily: heading, fontSize: 22, lineHeight: 26, fontWeight: '800', color: '#111111' },
  budget: { fontFamily: font, fontSize: 17, fontWeight: '800', color: '#111111' },
  meta: { flexDirection: 'row', alignItems: 'center', columnGap: 12, rowGap: 4, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  metaText: { fontFamily: font, fontSize: 14, fontWeight: '500', color: '#111111' },
  bio: { fontFamily: font, fontSize: 14, lineHeight: 19, color: '#111111' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  tag: { paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: '#F2F3F5' },
  tagText: { fontFamily: font, fontSize: 14, fontWeight: '500', color: '#111111' },
  mosaic: { flexDirection: 'row', gap: 2, backgroundColor: '#FFFFFF' },
  tile: { flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: '#E6E8EC' },
  nameplate: { position: 'absolute', left: 8, bottom: 8, maxWidth: '90%', paddingVertical: 2, paddingHorizontal: 9, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.82)' },
  nameplateText: { fontFamily: font, fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  open: { flex: 0.85, backgroundColor: '#FFF1EF', borderLeftWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(198,47,40,0.45)', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 },
  plus: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C62F28', alignItems: 'center', justifyContent: 'center' },
  openText: { fontFamily: font, fontSize: 14, fontWeight: '700', color: '#111111', textAlign: 'center' },
  spot: { paddingVertical: 2, paddingHorizontal: 9, borderRadius: 999, backgroundColor: '#FFE9E6' },
  helper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12 },
  helperText: { fontFamily: font, fontSize: 14, color: '#5F6368' },
});


