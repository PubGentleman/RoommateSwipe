import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PrivateRNImage as Image } from '../PrivateImage';
import { Wave2D3Shadow } from '../Wave2D3Card';
import { Fonts } from '../../constants/theme';
import { firstNameOf } from '../../utils/groupCardMembers';
import {
  G1, cardFacts, dealbreakerLine, groupForViewer, identityLine, mosaicRows, rosterNames, spotsLabel, spotsLeft, summaryLine,
  type G1Fact, type G1Group, type G1Member, type G1Variant, type MosaicTile,
} from '../../utils/groupG1';

export const G1_TAP = Platform.OS === 'android' ? 48 : 44;
export const g1Head: any = { fontFamily: Fonts?.display };
export const g1Body: any = Platform.OS === 'web' ? { fontFamily: Fonts?.sans } : {};
const cursor: any = Platform.OS === 'web' ? { cursor: 'pointer' } : null;
const ripple = Platform.OS === 'android' ? { color: 'rgba(17,17,17,0.12)' } : undefined;
const stop = (e: any) => { try { e?.stopPropagation?.(); } catch { /* no-op */ } };

export function G1Check({ size = 18 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: G1.check, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Identity checked">
      <Feather name="check" size={Math.round(size * 0.66)} color="#FFFFFF" />
    </View>
  );
}

export function G1PiPill({ label, testID }: { label: string; testID?: string }) {
  return (
    <View style={s.piPill} testID={testID}>
      <View style={s.piGlyph}><Text style={s.piGlyphText}>π</Text></View>
      <Text style={s.piPillText}>{label}</Text>
    </View>
  );
}

export function G1Avatar({ m, size = 40, radius, style }: { m: G1Member; size?: number; radius?: number; style?: any }) {
  const box = { width: size, height: size, borderRadius: radius ?? size / 2, overflow: 'hidden' as const };
  if (m.photo) return <Image source={{ uri: m.photo }} style={[box, { backgroundColor: G1.tile }, style]} resizeMode="cover" accessibilityLabel={`${firstNameOf(m.name)} photo`} />;
  return (
    <View style={[box, { backgroundColor: G1.tile, alignItems: 'center', justifyContent: 'center' }, style]}>
      {m.anonymous ? <Feather name="user" size={Math.round(size * 0.45)} color="#FFFFFF" />
        : <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: Math.max(14, Math.round(size * 0.4)) }}>{firstNameOf(m.name).charAt(0).toUpperCase()}</Text>}
    </View>
  );
}

function Tile({ t, open, openLabel, compact }: { t: MosaicTile; open: number; openLabel: string; compact: boolean }) {
  if (t.kind === 'open') {
    return (
      <View style={[s.tile, s.openTile]} testID="g1-open-spot">
        <View style={[s.plus, compact && { width: 30, height: 30, borderRadius: 15 }]}><Feather name="plus" size={compact ? 16 : 20} color={G1.ink} /></View>
        <Text style={[s.openTitle, compact && { fontSize: 14, lineHeight: 17 }]}>{openLabel}</Text>
        {open > 0 ? <Text style={s.openSub}>{`${open} spot${open === 1 ? '' : 's'} open`}</Text> : null}
      </View>
    );
  }
  if (t.kind === 'more') {
    return <View style={[s.tile, { alignItems: 'center', justifyContent: 'center' }]}><Text style={s.initial}>{`+${t.count}`}</Text></View>;
  }
  const m = t.member;
  return (
    <View style={s.tile}>
      {m.photo ? (
        <Image source={{ uri: m.photo }} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }, Platform.OS === 'web' ? ({ objectPosition: 'center 20%' } as any) : null]} accessibilityLabel={`${firstNameOf(m.name)} photo`} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          {m.anonymous ? <Feather name="user" size={36} color="#FFFFFF" /> : <Text style={s.initial}>{firstNameOf(m.name).charAt(0).toUpperCase()}</Text>}
        </View>
      )}
      {!m.anonymous ? (
        <View style={s.nameplate}>
          <Text style={s.nameplateText} numberOfLines={1}>{firstNameOf(m.name)}</Text>
          {m.verified ? <G1Check size={16} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export function G1Mosaic({ group, variant, height, heroLabel }: { group: G1Group; variant: G1Variant; height?: number; heroLabel?: string }) {
  const open = spotsLeft(group);
  const { width } = useWindowDimensions();
  const base = mosaicRows(group.members, open);
  // Very narrow phones: split four faces into two rows so nameplates stay readable.
  const rows = width < 360 && base.length === 1 && base[0].length > 3 ? [base[0].slice(0, 2), base[0].slice(2)] : base;
  const grid = rows.length > 1;
  const h = height ?? (grid ? 320 : 280);
  const left = heroLabel || (variant === 'host' ? (group.typeLabel || 'Pre-formed') : 'Roommate group');
  return (
    <View style={[s.mosaic, { height: h }]} testID="g1-mosaic">
      {rows.map((row, i) => (
        <View key={i} style={s.mosaicRow}>
          {row.map((t, j) => <Tile key={t.kind === 'member' ? t.member.id || j : t.kind} t={t} open={open} compact={grid || row.length > 3} openLabel={variant === 'swipe' ? 'Your spot?' : 'Open spot'} />)}
        </View>
      ))}
      <View style={s.heroPills} pointerEvents="none">
        <View style={s.darkPill}>
          <Feather name="users" size={14} color="#FFFFFF" />
          <Text style={s.darkPillText}>{left}</Text>
        </View>
        {variant === 'mine' ? (
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <View style={s.lightPill}><Text style={s.lightPillText}>{group.archived ? 'Archived' : 'Active'}</Text></View>
            {group.isAdmin ? <View style={s.adminPill}><Text style={s.lightPillText}>Admin</Text></View> : null}
          </View>
        ) : group.match != null && group.match > 0 ? <G1PiPill label={`${Math.round(group.match)}% Pi Match`} testID="g1-match" /> : null}
      </View>
    </View>
  );
}

export function G1Facts({ facts }: { facts: G1Fact[] }) {
  return (
    <View style={{ gap: 6 }}>
      {facts.map((f) => (
        <View key={f.key} style={[s.fact, f.stacked && { flexDirection: 'column', alignItems: 'flex-start', gap: 2 }]} testID={`g1-fact-${f.key}`}>
          <View style={s.factLabelWrap}>
            <Feather name={f.icon as any} size={15} color={G1.muted} />
            <Text style={s.factLabel}>{f.label}</Text>
          </View>
          <Text style={[s.factValue, f.stacked ? { textAlign: 'left' } : { flexShrink: 1, textAlign: 'right' }]}>
            {f.value}
            {f.sub ? <Text style={s.factSub}>{` · ${f.sub}`}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function G1Chips({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <View style={s.chips}>
      {items.map((v) => <View key={v} style={s.chip}><Text style={s.chipText}>{v}</Text></View>)}
    </View>
  );
}

export function G1Why({ text, label = 'Why you match' }: { text?: string | null; label?: string }) {
  if (!text) return null;
  return (
    <View style={s.why} testID="g1-why">
      <View style={[s.piGlyph, { backgroundColor: '#FFE9E6', marginTop: 1 }]}><Text style={[s.piGlyphText, { color: '#C62F28' }]}>π</Text></View>
      <Text style={s.whyText}><Text style={{ fontWeight: '800' }}>{`${label}: `}</Text>{text}</Text>
    </View>
  );
}

export function G1SpotsPill({ group }: { group: G1Group }) {
  return <View style={s.spotsPill}><Text style={s.darkPillText}>{spotsLabel(group)}</Text></View>;
}

export type G1Action = {
  key: string;
  label?: string;
  icon?: string;
  kind?: 'primary' | 'outline' | 'amber' | 'amberSolid';
  onPress: () => void;
  disabled?: boolean;
  a11y?: string;
  testID?: string;
};

export function G1Button({ a, style }: { a: G1Action; style?: StyleProp<ViewStyle> }) {
  const kind = a.kind || 'outline';
  const bg = kind === 'primary' ? G1.coral : kind === 'amber' ? G1.amberTint : kind === 'amberSolid' ? G1.amber : G1.card;
  const border = kind === 'outline' ? G1.outline : kind === 'amber' ? '#E0C98F' : bg;
  const iconOnly = !a.label;
  return (
    <Pressable
      onPress={(e) => { stop(e); a.onPress(); }}
      disabled={a.disabled}
      accessibilityRole="button"
      accessibilityLabel={a.a11y || a.label}
      accessibilityState={{ disabled: !!a.disabled }}
      testID={a.testID}
      android_ripple={ripple}
      style={({ pressed }: any) => [s.btn, { backgroundColor: bg, borderColor: border }, iconOnly ? s.iconBtn : s.textBtn, a.disabled && { opacity: 0.45 }, pressed && { opacity: 0.85 }, cursor, style]}
    >
      {a.icon ? <Feather name={a.icon as any} size={18} color={G1.ink} /> : null}
      {a.label ? <Text style={s.btnText}>{a.label}</Text> : null}
    </Pressable>
  );
}

export function G1Actions({ actions }: { actions: G1Action[] }) {
  if (!actions.length) return null;
  return <View style={s.actions}>{actions.map((a) => <G1Button key={a.key} a={a} />)}</View>;
}

export type G1Status = { key: string; label: string; icon?: string; tone?: 'coral' | 'amber' | 'neutral'; onPress?: () => void };

export interface G1GroupCardProps {
  group: G1Group;
  variant: G1Variant;
  actions?: G1Action[];
  statuses?: G1Status[];
  onOpen?: () => void;
  onMembers?: () => void;
  heroLabel?: string;
  heroHeight?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  rosterNote?: string;
}

export function G1GroupCard({ group: raw, variant, actions = [], statuses = [], onOpen, onMembers, heroLabel, heroHeight, testID, style, children, footer, rosterNote }: G1GroupCardProps) {
  const host = variant === 'host';
  const group = groupForViewer(raw, host);
  const names = rosterNames(group.members);
  const count = group.memberCount;
  const deal = host || variant === 'mine' ? null : dealbreakerLine(group.dealbreakers);
  const openMembers = onMembers || onOpen;
  const body = (
    <>
      <G1Mosaic group={group} variant={variant} height={heroHeight} heroLabel={heroLabel} />
      <View style={s.body}>
        <View style={s.identity}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 230, minWidth: 0, maxWidth: '100%' }}>
            <Text style={s.title} accessibilityRole="header" accessibilityLabel={group.name} textBreakStrategy="simple" numberOfLines={3} ellipsizeMode="tail">{group.name}</Text>
            <Text style={s.sub} textBreakStrategy="simple">{identityLine(group, variant)}</Text>
          </View>
          <G1SpotsPill group={group} />
        </View>
        <G1Facts facts={cardFacts(group, variant)} />
        <Text style={s.bio} numberOfLines={3}>{group.bio || summaryLine(group)}</Text>
        <G1Chips items={group.vibes} />
        {variant !== 'mine' ? <G1Why text={group.why} label={host ? "Pi's rationale" : 'Why you match'} /> : null}
        {deal ? <Text style={s.deal} testID="group-dealbreaker-note">{deal}</Text> : null}
      </View>
    </>
  );
  return (
    <Wave2D3Shadow style={[{ width: '100%' }, style]}>
      <View style={s.card} testID={testID}>
        {onOpen ? (
          <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`View ${group.name} and its members`} style={cursor}>{body}</Pressable>
        ) : <View>{body}</View>}
        <View style={s.lower}>
          {statuses.length ? (
            <View style={s.chips}>
              {statuses.map((st) => {
                const bg = st.tone === 'coral' ? G1.coralTint : st.tone === 'amber' ? G1.amberTint : G1.canvas;
                const inner = (<>{st.icon ? <Feather name={st.icon as any} size={14} color={st.tone === 'coral' ? G1.link : G1.ink} /> : null}<Text style={[s.chipText, st.tone === 'coral' && { color: G1.link }]}>{st.label}</Text></>);
                return st.onPress
                  ? <Pressable key={st.key} onPress={st.onPress} accessibilityRole="button" style={[s.chip, s.statusChip, { backgroundColor: bg, minHeight: G1_TAP }, cursor]}>{inner}</Pressable>
                  : <View key={st.key} style={[s.chip, s.statusChip, { backgroundColor: bg }]}>{inner}</View>;
              })}
            </View>
          ) : null}
          {children}
          <Pressable
            onPress={openMembers}
            disabled={!openMembers}
            accessibilityRole={openMembers ? 'button' : undefined}
            accessibilityLabel={`See the members of ${group.name}`}
            testID="g1-roster"
            style={[s.roster, openMembers ? cursor : null]}
          >
            <View style={s.rosterTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
                <View style={{ flexDirection: 'row' }}>
                  {group.members.slice(0, 4).map((m, i) => <G1Avatar key={m.id || i} m={m} size={40} style={{ marginLeft: i ? -12 : 0, borderWidth: 2, borderColor: '#FFFFFF' }} />)}
                </View>
                <Text style={s.rosterCount}>{`${count} roommate${count === 1 ? '' : 's'}`}</Text>
              </View>
              {openMembers ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                  <Text style={s.link}>Members</Text>
                  <Feather name="chevron-right" size={16} color={G1.link} />
                </View>
              ) : null}
            </View>
            {names || rosterNote ? <Text style={s.rosterNames} testID="group-card-member-names">{[names, rosterNote].filter(Boolean).join(' · ')}</Text> : null}
          </Pressable>
          <G1Actions actions={actions} />
          {footer}
        </View>
      </View>
    </Wave2D3Shadow>
  );
}

export default G1GroupCard;

const s = StyleSheet.create({
  card: { backgroundColor: G1.card, borderRadius: 16, borderWidth: 1, borderColor: G1.hairline, overflow: 'hidden' },
  mosaic: { width: '100%', backgroundColor: G1.ink, gap: 3, overflow: 'hidden' },
  mosaicRow: { flex: 1, flexDirection: 'row', gap: 3 },
  tile: { flex: 1, minWidth: 0, backgroundColor: G1.tile, overflow: 'hidden', justifyContent: 'flex-end' },
  initial: { color: '#FFFFFF', fontSize: 32, fontWeight: '800' },
  nameplate: { backgroundColor: G1.scrim, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 7, minHeight: 36 },
  nameplateText: { ...g1Body, color: '#FFFFFF', fontSize: 15, fontWeight: '800', flexShrink: 1 },
  openTile: { backgroundColor: G1.coral, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingTop: 40, gap: 4 },
  plus: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: G1.ink, alignItems: 'center', justifyContent: 'center' },
  openTitle: { ...g1Head, color: G1.ink, fontSize: 16, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  openSub: { ...g1Body, color: G1.ink, fontSize: 14, lineHeight: 17, fontWeight: '600', textAlign: 'center' },
  heroPills: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 6 },
  darkPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: G1.ink, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  darkPillText: { ...g1Body, color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  lightPill: { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  adminPill: { backgroundColor: G1.coral, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: G1.ink },
  lightPillText: { ...g1Body, color: G1.ink, fontSize: 14, fontWeight: '800' },
  piPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingLeft: 6, paddingRight: 10, paddingVertical: 5 },
  piGlyph: { width: 20, height: 20, borderRadius: 6, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  piGlyphText: { color: '#C62F28', fontSize: 14, lineHeight: 17, fontWeight: '800' },
  piPillText: { ...g1Body, color: '#C62F28', fontSize: 14, fontWeight: '800' },
  body: { paddingHorizontal: 16, paddingTop: 14, gap: 12 },
  lower: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  identity: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  title: { ...g1Head, color: G1.ink, fontSize: 22, lineHeight: 27, fontWeight: '800' },
  sub: { ...g1Body, color: G1.muted, fontSize: 14, lineHeight: 19, marginTop: 2 },
  spotsPill: { backgroundColor: G1.ink, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: G1.canvas, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 },
  factLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0, maxWidth: '100%' },
  factLabel: { ...g1Body, color: G1.muted, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  factValue: { ...g1Body, color: G1.ink, fontSize: 14, lineHeight: 19, fontWeight: '800' },
  factSub: { color: G1.muted, fontWeight: '600' },
  bio: { ...g1Body, color: G1.ink, fontSize: 15, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: G1.canvas, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chipText: { ...g1Body, color: G1.ink, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  why: { flexDirection: 'row', gap: 8, backgroundColor: '#FFF1EF', borderRadius: 12, padding: 10 },
  whyText: { ...g1Body, flex: 1, color: G1.ink, fontSize: 14, lineHeight: 20 },
  deal: { ...g1Body, color: G1.amberInk, fontSize: 14, fontWeight: '700' },
  roster: { backgroundColor: G1.canvas, borderRadius: 12, padding: 10, gap: 6, minHeight: G1_TAP },
  rosterTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  rosterCount: { ...g1Body, color: G1.ink, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  rosterNames: { ...g1Body, color: G1.muted, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  link: { ...g1Body, color: G1.link, fontSize: 14, fontWeight: '800' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  btn: { minHeight: 48, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
  textBtn: { flexGrow: 1, flexBasis: 96, paddingHorizontal: 12, paddingVertical: 8 },
  iconBtn: { width: 48, height: 48 },
  btnText: { ...g1Body, color: G1.ink, fontSize: 15, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
});
