import { HostRenterGender } from '../../components/HostRenterGender';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView, Modal, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrivateRNImage as Image } from '../PrivateImage';
import { Wave2D3Shadow } from '../Wave2D3Card';
import { useNativeRenterShell } from '../NativeRenterChrome';
import { firstNameOf, spotsFilledLabel } from '../../utils/groupCardMembers';
import {
  G1, budgetFigures, dealbreakerLine, detailFacts, groupForViewer, moveInLabel, spotsLabel, spotsLeft, stripHostMember, summaryLine,
  type G1Group, type G1Member,
} from '../../utils/groupG1';
import { G1Actions, G1Avatar, G1Button, G1Check, G1Chips, G1Facts, G1Mosaic, G1PiPill, G1SpotsPill, G1Why, G1_TAP, g1Body, g1Head, type G1Action } from './G1GroupCard';

const cursor: any = Platform.OS === 'web' ? { cursor: 'pointer' } : null;

export interface G1Listing {
  id: string;
  title: string;
  area?: string | null;
  rent?: number | null;
  photo?: string | null;
  note?: string | null;
}

export interface G1GroupDetailProps {
  group: G1Group;
  host?: boolean;
  viewerId?: string;
  actions: G1Action[];
  actionNote?: string | null;
  actionTitle?: string;
  listings: G1Listing[];
  listingsTitle?: string;
  listingsEmpty?: string;
  onListing?: (l: G1Listing) => void;
  onAllListings?: () => void;
  onMember?: (m: G1Member) => void;
  onReportMember?: (m: G1Member) => void;
  onBack?: () => void;
  onShare?: () => void;
  onReport?: () => void;
  hideAppBar?: boolean;
  status?: string | null;
  children?: React.ReactNode;
  testID?: string;
}

function Section({ title, right, children, testID }: { title?: string; right?: React.ReactNode; children: React.ReactNode; testID?: string }) {
  return (
    <Wave2D3Shadow>
      <View style={s.section} testID={testID}>
        {title ? (
          <View style={s.sectionHead}>
            <Text style={s.h2} accessibilityRole="header">{title}</Text>
            {right}
          </View>
        ) : null}
        {children}
      </View>
    </Wave2D3Shadow>
  );
}

function IconBtn({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[s.iconBtn, cursor]}>
      <Feather name={icon as any} size={20} color={G1.ink} />
    </Pressable>
  );
}

function memberTags(m: G1Member, host: boolean): string[] {
  if (host) return [];
  return [m.age != null ? String(m.age) : null, m.whatIDo || m.occupation || null, m.zodiac || null].filter(Boolean) as string[];
}

export function G1MemberRow({ m: raw, host, viewerId, onOpen, onReport }: { m: G1Member; host: boolean; viewerId?: string; onOpen?: (m: G1Member) => void; onReport?: (m: G1Member) => void }) {
  const m = host ? stripHostMember(raw) : raw;
  const me = !!viewerId && m.id === viewerId;
  const tags = memberTags(m, host);
  const first = firstNameOf(m.name);
  const canOpen = !!onOpen && !m.anonymous && !me;
  return (
    <Pressable
      onPress={canOpen ? () => onOpen!(m) : undefined}
      disabled={!canOpen}
      accessibilityRole={canOpen ? 'button' : undefined}
      accessibilityLabel={canOpen ? `View ${m.name}'s profile` : undefined}
      testID={`group-detail-member-${m.id}`}
      style={[s.member, canOpen ? cursor : null]}
    >
      <G1Avatar m={m} size={64} radius={12} />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={s.row}>
          <Text style={s.memberName}>{m.name}{me ? ' (you)' : ''}</Text>
          {m.verified ? <G1Check /> : null}
          {m.role === 'admin' || m.role === 'leader' ? <View style={s.admin}><Text style={s.adminText}>Admin</Text></View> : null}
          {!host && !me && m.fit != null && m.fit > 0 ? <G1PiPill label={`${Math.round(m.fit)}% fit`} testID="g1-member-fit" /> : null}
          {onReport && !m.anonymous ? (
            <Pressable onPress={(e: any) => { e?.stopPropagation?.(); onReport(m); }} accessibilityRole="button" accessibilityLabel={`Report or block ${m.name}`} style={[s.iconBtn, { marginLeft: 'auto' }, cursor]}>
              <Feather name="flag" size={16} color={G1.muted} />
            </Pressable>
          ) : null}
        </View>
        {host && !me && !m.anonymous ? <HostRenterGender renterId={m.id} /> : null}
        {tags.length ? <Text style={s.muted} testID="g1-member-tags">{tags.join(' · ')}</Text> : null}
        {m.bio ? <Text style={s.body} numberOfLines={3}>{m.bio}</Text> : null}
        <G1Chips items={(m.lifestyle || []).slice(0, 4)} />
        {!host && !me && m.dealbreaker != null ? (
          <Text style={s.deal}>{m.dealbreaker ? 'Possible dealbreaker with you' : 'No dealbreakers with you'}</Text>
        ) : null}
        {canOpen ? (
          <View style={s.linkRow}>
            <Text style={s.link}>{host ? `View ${first}'s profile` : `View ${first}'s roommate profile`}</Text>
            <Feather name="chevron-right" size={16} color={G1.link} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function G1MemberPreview({ m: raw, host, onClose }: { m: G1Member | null; host: boolean; onClose: () => void }) {
  const m = raw && host ? stripHostMember(raw) : raw;
  return (
    <Modal visible={!!m} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}} testID="g1-member-preview">
          {m ? (
            <ScrollView contentContainerStyle={{ padding: 20, gap: 12, alignItems: 'center' }}>
              <G1Avatar m={m} size={120} radius={16} />
              <View style={[s.row, { justifyContent: 'center' }]}>
                <Text style={s.h2}>{m.name}</Text>
                {m.verified ? <G1Check /> : null}
              </View>
              {host && !m.anonymous ? <HostRenterGender renterId={m.id} testID="renter-detail-gender" /> : null}
              {memberTags(m, host).length ? <Text style={s.muted}>{memberTags(m, host).join(' · ')}</Text> : null}
              {m.bio ? <Text style={[s.body, { textAlign: 'center' }]}>{m.bio}</Text> : null}
              <G1Chips items={m.lifestyle || []} />
              <G1Button a={{ key: 'close', label: 'Close', kind: 'primary', onPress: onClose }} style={{ alignSelf: 'stretch', flexBasis: 'auto', flexGrow: 0 }} />
            </ScrollView>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function G1GroupDetail(p: G1GroupDetailProps) {
  const host = !!p.host;
  const g = groupForViewer(p.group, host);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const inShell = useNativeRenterShell();
  const wide = Platform.OS === 'web' && width >= 1100;
  const [preview, setPreview] = useState<G1Member | null>(null);
  const open = spotsLeft(g);
  const b = budgetFigures(g);
  const deal = host ? null : dealbreakerLine(g.dealbreakers);
  const openMember = (m: G1Member) => { if (!host && p.onMember) p.onMember(m); else setPreview(m); };
  const sub = [spotsFilledLabel(g.memberCount, g.maxMembers), g.typeLabel ? `${g.typeLabel} group` : null, p.status || (open > 0 ? 'Open to new roommates' : null)].filter(Boolean).join(' · ');
  const named = g.members.filter((m) => !m.anonymous);

  const hero = (
    <Wave2D3Shadow>
      <View style={s.heroCard}>
        <G1Mosaic group={g} variant={host ? 'host' : 'swipe'} height={wide ? 340 : 290} />
        <View style={[s.section, { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }]}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 230, minWidth: 0, maxWidth: '100%' }}>
            <Text style={s.title} accessibilityRole="header" accessibilityLabel={g.name} textBreakStrategy="simple" numberOfLines={3} ellipsizeMode="tail">{g.name}</Text>
            <Text style={s.muted} textBreakStrategy="simple">{sub}</Text>
          </View>
          <G1SpotsPill group={g} />
        </View>
      </View>
    </Wave2D3Shadow>
  );

  const facts = <Section testID="g1-detail-facts"><G1Facts facts={detailFacts(g)} /></Section>;

  const about = (
    <Section title="About this group" testID="g1-detail-about">
      <Text style={s.body}>{g.bio || summaryLine(g)}</Text>
      <G1Chips items={g.vibes} />
      <G1Why text={g.why} label={host ? "Pi's rationale" : 'Why you match'} />
      {deal ? <Text style={s.deal} testID="group-dealbreaker-note">{deal}</Text> : null}
    </Section>
  );

  const roster = (
    <Section title={`People in this group (${g.memberCount})`} right={named.length ? <Text style={s.muted}>Tap a roommate to open their profile</Text> : null} testID="group-detail-members">
      {named.length === 0 ? <Text style={s.muted} testID="group-members-empty">Member profiles aren't available for this group yet.</Text> : null}
      {named.map((m) => <G1MemberRow key={m.id} m={m} host={host} viewerId={p.viewerId} onOpen={openMember} onReport={p.onReportMember} />)}
      {open > 0 ? (
        <View style={s.openRow}>
          <Feather name="plus-circle" size={20} color={G1.link} />
          <Text style={s.openText}>{spotsLabel(g)}</Text>
        </View>
      ) : null}
    </Section>
  );

  const shortlist = (
    <Section
      title={`${p.listingsTitle || 'Shortlisted apartments'} (${p.listings.length})`}
      testID="g1-shortlist"
      right={p.onAllListings ? <Pressable onPress={p.onAllListings} accessibilityRole="button" style={[s.linkRow, cursor]}><Text style={s.link}>See all</Text></Pressable> : null}
    >
      {p.listings.length === 0 ? <Text style={s.muted}>{p.listingsEmpty || 'No apartments shortlisted yet.'}</Text> : null}
      {p.listings.map((l) => (
        <Pressable key={l.id} onPress={p.onListing ? () => p.onListing!(l) : undefined} disabled={!p.onListing} accessibilityRole={p.onListing ? 'button' : undefined} accessibilityLabel={`View ${l.title}`} style={[s.listing, p.onListing ? cursor : null]}>
          {l.photo ? <Image source={{ uri: l.photo }} style={s.listingImg} resizeMode="cover" /> : <View style={[s.listingImg, { alignItems: 'center', justifyContent: 'center', backgroundColor: G1.tile }]}><Feather name="home" size={22} color="#FFFFFF" /></View>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.listingTitle} numberOfLines={2}>{l.title}</Text>
            <Text style={s.muted}>{[l.area, l.rent ? `$${Math.round(l.rent).toLocaleString('en-US')}/mo` : null].filter(Boolean).join(' · ')}</Text>
            {l.note ? <Text style={s.listingNote}>{l.note}</Text> : null}
          </View>
          {p.onListing ? <Text style={s.link}>View</Text> : null}
        </Pressable>
      ))}
    </Section>
  );

  const rail = (
    <Section title={p.actionTitle || (host ? 'Reach this group' : 'Join this group')} right={g.match ? <G1PiPill label={`${Math.round(g.match)}% Pi Match`} /> : null} testID="g1-detail-rail">
      <G1Facts facts={[
        { key: 'r-spots', icon: 'users', label: 'Spots left', value: spotsLabel(g) },
        { key: 'r-move', icon: 'calendar', label: 'Move-in', value: moveInLabel(g.moveIn) },
        ...(b ? [{ key: 'r-pp', icon: 'dollar-sign', label: 'Per person', value: `~$${Math.round(b.perPerson).toLocaleString('en-US')}/mo` }] : []),
      ]} />
      <G1Actions actions={p.actions} />
      {p.actionNote ? <Text style={s.muted}>{p.actionNote}</Text> : null}
    </Section>
  );

  return (
    <View style={s.root} testID={p.testID || (host ? 'g1-detail-host' : 'g1-detail-renter')}>
      {!p.hideAppBar && !wide ? (
        <View style={[s.appBar, { paddingTop: (Platform.OS === 'web' || inShell ? 0 : insets.top) + 6 }]}>
          {p.onBack ? <IconBtn icon="arrow-left" label="Back" onPress={p.onBack} /> : null}
          <Text style={s.appTitle} numberOfLines={1}>Roommate group</Text>
          {p.onReport ? <IconBtn icon="flag" label="Report group" onPress={p.onReport} /> : null}
          {p.onShare ? <IconBtn icon="share-2" label="Share group" onPress={p.onShare} /> : null}
        </View>
      ) : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.scroll, wide && { padding: 32, maxWidth: 1320 }]}>
        {wide && !p.hideAppBar ? (
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            {p.onBack ? (
              <Pressable onPress={p.onBack} accessibilityRole="button" style={[s.linkRow, cursor]}>
                <Feather name="arrow-left" size={16} color={G1.link} />
                <Text style={s.link}>Back to groups</Text>
              </Pressable>
            ) : <View />}
            <View style={s.row}>
              {p.onReport ? <IconBtn icon="flag" label="Report group" onPress={p.onReport} /> : null}
              {p.onShare ? <IconBtn icon="share-2" label="Share group" onPress={p.onShare} /> : null}
            </View>
          </View>
        ) : null}
        {wide ? (
          <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, minWidth: 0, gap: 16 }}>{hero}{facts}{about}{roster}{p.children}</View>
            <View style={[{ width: 400, gap: 16 }, { position: 'sticky', top: 16 } as any]}>{rail}{shortlist}</View>
          </View>
        ) : (
          <View style={{ gap: 14 }}>{hero}{facts}{about}{roster}{shortlist}{p.children}{p.actionNote ? <Text style={s.muted}>{p.actionNote}</Text> : null}</View>
        )}
      </ScrollView>
      {!wide && p.actions.length ? (
        <View style={[s.bar, { paddingBottom: Platform.OS === 'web' ? 10 : insets.bottom + 72 }]} testID="g1-detail-actions">
          <G1Actions actions={p.actions} />
        </View>
      ) : null}
      <G1MemberPreview m={preview} host={host} onClose={() => setPreview(null)} />
    </View>
  );
}

export default G1GroupDetail;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: G1.canvas, minHeight: 0 },
  appBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 6, backgroundColor: G1.card, borderBottomWidth: 1, borderBottomColor: G1.hairline },
  appTitle: { ...g1Head, flex: 1, color: G1.ink, fontSize: 18, fontWeight: '800' },
  iconBtn: { width: G1_TAP, height: G1_TAP, borderRadius: G1_TAP / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: G1.canvas },
  scroll: { padding: 16, paddingBottom: 32, gap: 14, width: '100%', alignSelf: 'center', maxWidth: 760 },
  heroCard: { backgroundColor: G1.card, borderRadius: 16, overflow: 'hidden' },
  section: { backgroundColor: G1.card, borderRadius: 16, padding: 16, gap: 12 },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { ...g1Head, color: G1.ink, fontSize: 24, lineHeight: 30, fontWeight: '800', marginBottom: 2 },
  h2: { ...g1Head, color: G1.ink, fontSize: 18, lineHeight: 24, fontWeight: '800', flexShrink: 1 },
  body: { ...g1Body, color: G1.ink, fontSize: 15, lineHeight: 21 },
  muted: { ...g1Body, color: G1.muted, fontSize: 14, lineHeight: 19 },
  deal: { ...g1Body, color: G1.amberInk, fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  member: { flexDirection: 'row', gap: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.1)', borderRadius: 14, padding: 12, backgroundColor: G1.card },
  memberName: { ...g1Head, color: G1.ink, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  admin: { backgroundColor: G1.coralTint, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  adminText: { ...g1Body, color: G1.link, fontSize: 14, fontWeight: '800' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: G1_TAP },
  link: { ...g1Body, color: G1.link, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: G1.coral, backgroundColor: G1.coralTint, borderRadius: 14, padding: 14 },
  openText: { ...g1Body, color: G1.ink, fontSize: 15, fontWeight: '800' },
  listing: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: G1.canvas, borderRadius: 12, padding: 10, minHeight: 64 },
  listingImg: { width: 64, height: 64, borderRadius: 10, backgroundColor: G1.outline },
  listingTitle: { ...g1Body, color: G1.ink, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  listingNote: { ...g1Body, color: G1.ink, fontSize: 14, fontWeight: '700', marginTop: 2 },
  bar: { backgroundColor: G1.card, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.1)', paddingHorizontal: 12, paddingTop: 10, ...Platform.select({ android: { elevation: 4 }, default: {} }) },
  overlay: { flex: 1, backgroundColor: 'rgba(17,17,17,0.5)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: G1.card, borderRadius: 16, width: '100%', maxWidth: 420, maxHeight: '85%', overflow: 'hidden' },
});
