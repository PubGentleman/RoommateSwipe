import React from 'react';
import { View, Text, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H4, Lead, Row, CTABanner, CARD_SHADOW } from './_shell';
import { UserIcon, CompassIcon, UsersIcon, HomeIcon, MessageIcon, BookmarkIcon } from '../../../components/ui/LucideIcons';
import { ListingTypeTag, SubwayBullets, AttributeChips } from '../../../components/ui/DirectionACard';
import { PI_POWERED_LABEL } from '../../../components/ui/PiBadge';

import { palette } from '../../../constants/tokens';
import { MarketingPhoto, PhotoBanner } from './_photos';
import { CityAreasLink } from './_cityAreasLink';
const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};

type StepKey = 'profile' | 'discover' | 'groups' | 'home';

const STEPS: Array<{
  n: number;
  key: StepKey;
  title: string;
  body: string;
  asideHead: string;
  asideBody: string;
  reverse?: boolean;
}> = [
  {
    n: 1,
    key: 'profile',
    title: 'Create your profile',
    body: 'Set your monthly budget, target NYC neighborhoods, move-in window, and household habits. Optional roommate preferences start off by default and stay separate from Terms.',
    asideHead: 'What you set',
    asideBody: 'Neighborhoods · Monthly budget · Move-in date · Lifestyle habits · Optional opt-ins (all OFF by default)',
  },
  {
    n: 2,
    key: 'discover',
    title: 'Discover rooms & roommates',
    body: 'Browse shared rooms, whole units, and potential roommates inside one Discover hub with clear subway commute times. Pi chat learning is off by default and strictly opt-in.',
    asideHead: 'What you see',
    asideBody: 'Listing type tags · MTA subway lines & commute minutes · Flat amber Pi notes based on stated inputs',
    reverse: true,
  },
  {
    n: 3,
    key: 'groups',
    title: 'Form groups & message',
    body: 'Connect with matches, form a group of 2–6 people, and message directly. No per-message or per-match fees.',
    asideHead: 'Group tools',
    asideBody: 'Built-in messaging · Shared shortlists · Move-in coordination · Zero per-match fees',
  },
  {
    n: 4,
    key: 'home',
    title: 'Move into your block',
    body: 'Filter by rent, lease timing, and location. Coordinate tours directly with hosts.',
    asideHead: 'Housing clarity',
    asideBody: 'Direct host contact · Flat monthly plans, zero placement fees',
    reverse: true,
  },
];

const TIMELINE = [
  { step: '01', week: 'Week 1–2', title: 'Profile & Discover', body: 'Create your profile and browse NYC rooms and roommates.' },
  { step: '02', week: 'Week 2–3', title: 'Conversations & matches', body: 'Chat with matches and align on budget, timing, and neighborhoods.' },
  { step: '03', week: 'Week 3–4', title: 'Tours & shortlists', body: 'Message hosts directly and schedule tours with your group.' },
  { step: '04', week: 'Week 4–6', title: 'Lease & move in', body: 'Finalize directly with the host or landlord and coordinate move-in.' },
];

function StepIcon({ stepKey }: { stepKey: StepKey }) {
  switch (stepKey) {
    case 'profile': return <UserIcon size={22} color="#111111" />;
    case 'discover': return <CompassIcon size={22} color="#111111" />;
    case 'groups': return <UsersIcon size={22} color="#111111" />;
    case 'home': return <HomeIcon size={22} color="#111111" />;
  }
}

function StepDiagram({ stepKey }: { stepKey: StepKey }) {
  if (stepKey === 'profile') {
    return (
      <View style={ds.frame}>
        <View style={ds.frameHead}>
          <Text style={ds.frameLabel}>Profile setup</Text>
          <Text style={ds.frameMeta}>Example</Text>
        </View>
        <View style={ds.frameBody}>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>Budget</Text><Text style={ds.fieldV}>$1,200 – $1,600/mo</Text></View>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>Areas</Text><Text style={ds.fieldV}>Bed-Stuy · Bushwick</Text></View>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>Move-in</Text><Text style={ds.fieldV}>Jan 15</Text></View>
          <View style={ds.optInBox}>
            <Text style={ds.optInHead}>4 optional opt-ins · all off by default</Text>
            <Text style={ds.optInSub}>Gender · Age range · Zodiac · Pi chat learning</Text>
          </View>
        </View>
      </View>
    );
  }
  if (stepKey === 'discover') {
    return (
      <View style={ds.frame}>
        <View style={ds.frameHead}>
          <Text style={ds.frameLabel}>Discover card</Text>
          <BookmarkIcon size={16} color="#111111" filled fillColor={palette.coral} />
        </View>
        <View style={ds.frameBody}>
          <ListingTypeTag label="Room in shared apt" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={ds.rent}>$1,450<Text style={ds.mo}>/mo</Text></Text>
            <Text style={ds.frameMeta}>Bushwick</Text>
          </View>
          <SubwayBullets lines={['L', 'M']} commuteText="24 min to Midtown" />
          <AttributeChips items={['Laundry', 'Elevator', 'Furnished']} />
          <View style={ds.piRow}>
            <View style={ds.piChip}><Text style={ds.piChipText}>Pi</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={ds.piHead}>Ask Pi about this room</Text>
              <Text style={ds.piSub}>{PI_POWERED_LABEL}</Text>
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (stepKey === 'groups') {
    return (
      <View style={ds.frame}>
        <View style={ds.frameHead}>
          <Text style={ds.frameLabel}>Group & chat</Text>
          <MessageIcon size={16} color="#111111" />
        </View>
        <View style={ds.frameBody}>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>Group size</Text><Text style={ds.fieldV}>2–6 roommates</Text></View>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>Host chat</Text><Text style={ds.fieldV}>Direct</Text></View>
          <View style={ds.msgBar}>
            <Text style={ds.msgBarLabel}>Shared shortlist · 3 apartments</Text>
          </View>
          <SubwayBullets lines={['A', 'C', 'G']} commuteText="Matched commutes" />
        </View>
      </View>
    );
  }
  return (
    <View style={ds.frame}>
      <View style={ds.frameHead}>
        <Text style={ds.frameLabel}>Listing detail</Text>
        <Text style={ds.frameMeta}>Whole unit</Text>
      </View>
      <View style={ds.frameBody}>
        <ListingTypeTag label="Whole unit" />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={ds.rent}>$2,900<Text style={ds.mo}>/mo</Text></Text>
          <Text style={ds.frameMeta}>Astoria</Text>
        </View>
        <SubwayBullets lines={['N', 'W']} commuteText="22 min to Midtown" />
      </View>
    </View>
  );
}

export default function WebHowItWorksScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const { width } = useWindowDimensions();
  const narrow = width < 560;

  return (
    <MarketingShell active="WebHowItWorks">
      <Section bg={M.bg2} pad={52}>
        <Row>
          <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
            <Eyebrow>Step by step</Eyebrow>
            <H1 style={{ marginTop: 14, marginBottom: 12 }}>How Rhome works</H1>
            <Lead style={{ maxWidth: 560 }}>From setting your budget and neighborhoods to messaging hosts directly — with clear rules and zero placement fees.</Lead>
            <CityAreasLink style={{ marginTop: 12 }} />
          </View>
          <View style={{ flex: 1, minWidth: 0, width: '100%' }}>
            <MarketingPhoto photo="brownstone" height={width < 768 ? 200 : 300} caption />
          </View>
        </Row>
      </Section>

      {STEPS.map((st, idx) => (
        <Section key={st.n} bg={idx % 2 === 0 ? M.bg : M.bg2} pad={48}>
          <Row reverse={st.reverse}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={ds.stepTop}>
                <View style={ds.iconBox}>
                  <StepIcon stepKey={st.key} />
                </View>
                <View style={ds.stepBadge}>
                  <Text style={ds.stepBadgeText}>Step {st.n} of 4</Text>
                </View>
              </View>
              <H2 style={{ marginBottom: 12 }}>{st.title}</H2>
              <Text style={ds.body}>{st.body}</Text>
              <View style={ds.asideBox}>
                <Text style={ds.asideHead}>{st.asideHead}</Text>
                <Text style={ds.asideBody}>{st.asideBody}</Text>
              </View>
            </View>
            <View style={{ flex: 1, width: '100%', minWidth: 0 }}>
              <StepDiagram stepKey={st.key} />
            </View>
          </Row>
        </Section>
      ))}

      <Section bg={M.bg} pad={56}>
        <PhotoBanner photo="dinner" height={340} mobileHeight={230} style={{ marginBottom: 48 }} />
        <View style={{ marginBottom: 28 }}>
          <Eyebrow>Timeline</Eyebrow>
          <H2 style={{ marginTop: 12 }}>Typical search rhythm</H2>
        </View>
        <View style={ds.timeline}>
          {TIMELINE.map((tl) => (
            <View key={tl.week} style={[ds.tlRow, narrow && { flexDirection: 'column', gap: 10 }]}>
              <View style={[ds.tlLeft, narrow && { width: 'auto' }]}>
                <Text style={ds.tlStep}>{tl.step}</Text>
                <View style={ds.tlWeekBox}>
                  <Text style={ds.tlWeekText}>{tl.week}</Text>
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <H4 style={{ marginBottom: 4 }}>{tl.title}</H4>
                <Text style={{ color: M.ink2, fontSize: 14, lineHeight: 20, ...FONT_BODY }}>{tl.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </Section>

      <CTABanner
        title="Ready to get started?"
        sub="Browse rooms and roommates across New York City."
        ctaLabel="Join the Waitlist"
        onPress={() => go('WebDownload')}
      />
    </MarketingShell>
  );
}


const ds = StyleSheet.create({
  stepTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: M.bg3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadge: {
    borderRadius: 999,
    backgroundColor: M.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  stepBadgeText: { fontSize: 14, fontWeight: '700', color: M.primaryText, ...FONT_BODY },
  body: { fontSize: 15.5, color: M.ink2, lineHeight: 25, marginBottom: 18, ...FONT_BODY },
  asideBox: {
    padding: 16,
    backgroundColor: M.bg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: M.hairline,
    ...CARD_SHADOW,
  },
  asideHead: { fontSize: 14, fontWeight: '700', color: M.ink, marginBottom: 6, ...FONT_DISPLAY },
  asideBody: { fontSize: 14, color: M.ink2, lineHeight: 21, ...FONT_BODY },
  frame: {
    backgroundColor: M.bg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: M.hairline,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  frameHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: M.line,
    backgroundColor: M.bg,
  },
  frameLabel: { fontSize: 14, fontWeight: '700', color: M.ink, ...FONT_DISPLAY },
  frameMeta: { fontSize: 14, fontWeight: '600', color: M.ink2, ...FONT_BODY },
  frameBody: { padding: 18, gap: 12 },
  fieldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: M.line,
    paddingBottom: 8,
  },
  fieldK: { fontSize: 14, fontWeight: '600', color: M.ink2, ...FONT_BODY },
  fieldV: { fontSize: 14, fontWeight: '700', color: M.ink, fontVariantNumeric: 'tabular-nums', ...FONT_BODY },
  optInBox: { backgroundColor: M.bg2, borderRadius: 12, padding: 12, gap: 3 },
  optInHead: { fontSize: 14, fontWeight: '700', color: M.ink, ...FONT_BODY },
  optInSub: { fontSize: 14, color: M.ink2, ...FONT_BODY },
  rent: { fontSize: 26, fontWeight: '800', color: M.ink, fontVariantNumeric: 'tabular-nums', ...FONT_DISPLAY },
  mo: { fontSize: 14, fontWeight: '500', color: M.ink2, ...FONT_BODY },
  piRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFF1EF',
  },
  piChip: { width: 36, height: 36, borderRadius: 999, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  piChipText: { fontSize: 14, fontWeight: '800', color: '#C62F28', ...FONT_DISPLAY },
  piHead: { fontSize: 14, fontWeight: '700', color: M.ink, ...FONT_BODY },
  piSub: { fontSize: 14, fontWeight: '500', color: '#C62F28', ...FONT_BODY },
  msgBar: { backgroundColor: M.primaryLight, borderRadius: 12, padding: 12 },
  msgBarLabel: { fontSize: 14, fontWeight: '700', color: M.ink, ...FONT_BODY },
  timeline: { gap: 12 },
  tlRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    padding: 18,
    backgroundColor: M.bg2,
    borderRadius: 16,
  },
  tlLeft: { width: 150, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tlStep: { fontSize: 14, fontWeight: '800', color: M.ink, ...FONT_DISPLAY },
  tlWeekBox: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: M.amber },
  tlWeekText: { fontSize: 14, fontWeight: '700', color: M.ink, ...FONT_BODY },
});
