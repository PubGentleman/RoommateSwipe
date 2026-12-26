import React from 'react';
import { View, Text, Platform, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H4, Lead, Row, CTABanner } from './_shell';
import { UserIcon, CompassIcon, UsersIcon, HomeIcon, MessageIcon, BookmarkIcon } from '../../../components/ui/LucideIcons';
import { ListingTypeTag, SubwayBullets, AttributeChips } from '../../../components/ui/DirectionACard';
import { PiBadge, PI_POWERED_LABEL } from '../../../components/ui/PiBadge';

import { palette } from '../../../constants/tokens';
const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};
const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontVariantNumeric: 'tabular-nums' } as any) : {};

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
    asideHead: 'WHAT YOU SET',
    asideBody: 'Neighborhoods · Monthly budget · Move-in date · Lifestyle habits · Optional opt-ins (all OFF by default)',
  },
  {
    n: 2,
    key: 'discover',
    title: 'Discover rooms & roommates',
    body: 'Browse shared rooms, whole units, and potential roommates inside one Discover hub with clear subway commute times. Pi chat learning is off by default and strictly opt-in.',
    asideHead: 'WHAT YOU SEE',
    asideBody: 'Listing type tags · MTA subway lines & commute minutes · Flat amber Pi notes based on stated inputs',
    reverse: true,
  },
  {
    n: 3,
    key: 'groups',
    title: 'Form groups & message',
    body: 'Connect with matches, form a group of 2–6 people, and message directly. Messaging hosts is free.',
    asideHead: 'GROUP TOOLS',
    asideBody: 'Built-in messaging · Shared shortlists · Move-in coordination · Zero per-match fees',
  },
  {
    n: 4,
    key: 'home',
    title: 'Move into your block',
    body: 'Filter by rent, lease timing, and location. Coordinate tours directly with hosts — Rhome is a technology platform, not a real estate broker.',
    asideHead: 'HOUSING CLARITY',
    asideBody: 'Direct host contact · Fair Housing notice on every listing · Flat monthly plans, zero placement fees',
    reverse: true,
  },
];

const TIMELINE = [
  { step: '01', week: 'WEEK 1–2', title: 'Profile & Discover', body: 'Create your profile and browse NYC rooms and roommates.' },
  { step: '02', week: 'WEEK 2–3', title: 'Conversations & matches', body: 'Chat with matches and align on budget, timing, and neighborhoods.' },
  { step: '03', week: 'WEEK 3–4', title: 'Tours & shortlists', body: 'Message hosts for free and schedule tours with your group.' },
  { step: '04', week: 'WEEK 4–6', title: 'Lease & move in', body: 'Finalize directly with the host or landlord and coordinate move-in.' },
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
          <Text style={ds.frameLabel}>01 · PROFILE SETUP</Text>
          <Text style={ds.frameMeta}>EXAMPLE</Text>
        </View>
        <View style={ds.frameBody}>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>BUDGET</Text><Text style={ds.fieldV}>$1,200 – $1,600/MO</Text></View>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>AREAS</Text><Text style={ds.fieldV}>BED-STUY · BUSHWICK</Text></View>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>MOVE-IN</Text><Text style={ds.fieldV}>JAN 15</Text></View>
          <View style={ds.optInBox}>
            <Text style={ds.optInHead}>4 OPTIONAL OPT-INS · ALL OFF BY DEFAULT</Text>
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
          <Text style={ds.frameLabel}>02 · DISCOVER CARD</Text>
          <BookmarkIcon size={16} color="#111111" filled fillColor={palette.coral} />
        </View>
        <View style={ds.frameBody}>
          <ListingTypeTag label="ROOM IN SHARED APT" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={ds.rent}>$1,450<Text style={ds.mo}>/mo</Text></Text>
            <Text style={ds.frameMeta}>BUSHWICK</Text>
          </View>
          <SubwayBullets lines={['L', 'M']} commuteText="24 MIN TO MIDTOWN" />
          <AttributeChips items={['LAUNDRY', 'ELEVATOR', 'FURNISHED']} />
          <View style={ds.piRow}>
            <PiBadge size={24} mode="light" />
            <View style={{ flex: 1 }}>
              <Text style={ds.piHead}>ASK PI ABOUT THIS ROOM</Text>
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
          <Text style={ds.frameLabel}>03 · GROUP & CHAT</Text>
          <MessageIcon size={16} color="#111111" />
        </View>
        <View style={ds.frameBody}>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>GROUP SIZE</Text><Text style={ds.fieldV}>2–6 ROOMMATES</Text></View>
          <View style={ds.fieldRow}><Text style={ds.fieldK}>HOST CHAT</Text><Text style={[ds.fieldV, { color: '#166534' }]}>FREE</Text></View>
          <View style={ds.msgBar}>
            <Text style={ds.msgBarLabel}>SHARED SHORTLIST · 3 APARTMENTS</Text>
          </View>
          <SubwayBullets lines={['A', 'C', 'G']} commuteText="MATCHED COMMUTES" />
        </View>
      </View>
    );
  }
  return (
    <View style={ds.frame}>
      <View style={ds.frameHead}>
        <Text style={ds.frameLabel}>04 · LISTING DETAIL</Text>
        <Text style={ds.frameMeta}>WHOLE UNIT</Text>
      </View>
      <View style={ds.frameBody}>
        <ListingTypeTag label="WHOLE UNIT" />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={ds.rent}>$2,900<Text style={ds.mo}>/mo</Text></Text>
          <Text style={ds.frameMeta}>ASTORIA</Text>
        </View>
        <SubwayBullets lines={['N', 'W']} commuteText="22 MIN TO MIDTOWN" />
        <View style={ds.fairBox}>
          <Text style={ds.fairText}>FAIR HOUSING NOTICE · Technology platform, not a broker. Zero placement fees.</Text>
        </View>
      </View>
    </View>
  );
}

export default function WebHowItWorksScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  return (
    <MarketingShell active="WebHowItWorks">
      <Section bg={M.bg2} pad={52}>
        <View style={{ alignItems: 'flex-start', maxWidth: 680 }}>
          <Eyebrow>STEP BY STEP</Eyebrow>
          <H1 style={{ marginTop: 14, marginBottom: 12 }}>How Rhome works</H1>
          <Lead>From setting your budget and neighborhoods to messaging hosts directly — with clear rules and zero placement fees.</Lead>
        </View>
      </Section>

      {STEPS.map((st, idx) => (
        <Section key={st.n} bg={idx % 2 === 0 ? M.bg : M.bg2} pad={48}>
          <Row reverse={st.reverse}>
            <View style={{ flex: 1 }}>
              <View style={ds.stepTop}>
                <View style={ds.iconBox}>
                  <StepIcon stepKey={st.key} />
                </View>
                <View style={ds.stepBadge}>
                  <Text style={ds.stepBadgeText}>STEP 0{st.n} OF 04</Text>
                </View>
              </View>
              <H2 style={{ marginBottom: 12 }}>{st.title}</H2>
              <Text style={ds.body}>{st.body}</Text>
              <View style={ds.asideBox}>
                <Text style={ds.asideHead}>{st.asideHead}</Text>
                <Text style={ds.asideBody}>{st.asideBody}</Text>
              </View>
            </View>
            <View style={{ flex: 1, width: '100%' }}>
              <StepDiagram stepKey={st.key} />
            </View>
          </Row>
        </Section>
      ))}

      <Section bg={M.bg} pad={48}>
        <View style={{ marginBottom: 28 }}>
          <Eyebrow>TIMELINE</Eyebrow>
          <H2 style={{ marginTop: 12 }}>Typical search rhythm</H2>
        </View>
        <View style={ds.timeline}>
          {TIMELINE.map((tl) => (
            <View key={tl.week} style={ds.tlRow}>
              <View style={ds.tlLeft}>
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
        sub="Browse rooms and roommates across New York City. Messaging hosts is free."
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
    borderWidth: 1,
    borderColor: '#111111',
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadge: {
    borderWidth: 1,
    borderColor: '#111111',
    borderRadius: 2,
    backgroundColor: '#FFB000',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  stepBadgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: '#111111', ...FONT_MONO },
  body: { fontSize: 15.5, color: M.ink2, lineHeight: 25, marginBottom: 18, ...FONT_BODY },
  asideBox: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#111111',
    borderLeftWidth: 4,
    borderLeftColor: palette.coral,
  },
  asideHead: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: '#111111', marginBottom: 6, ...FONT_MONO },
  asideBody: { fontSize: 13.5, color: M.ink2, lineHeight: 21, ...FONT_BODY },
  frame: { borderWidth: 1, borderColor: '#111111', backgroundColor: '#FFFFFF' },
  frameHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#111111',
    backgroundColor: '#F4F4F2',
  },
  frameLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.7, color: '#111111', ...FONT_MONO },
  frameMeta: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.5, color: '#4A4F55', ...FONT_MONO },
  frameBody: { padding: 18, gap: 12 },
  fieldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#D4D4CE',
    paddingBottom: 8,
  },
  fieldK: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: '#4A4F55', ...FONT_MONO },
  fieldV: { fontSize: 12.5, fontWeight: '700', color: '#111111', ...FONT_MONO },
  optInBox: { borderWidth: 1, borderColor: '#111111', backgroundColor: '#F4F4F2', padding: 12, gap: 3 },
  optInHead: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.5, color: '#111111', ...FONT_MONO },
  optInSub: { fontSize: 12.5, color: '#4A4F55', ...FONT_BODY },
  rent: { fontSize: 26, fontWeight: '800', color: '#111111', ...FONT_DISPLAY },
  mo: { fontSize: 12.5, fontWeight: '500', color: '#4A4F55', ...FONT_MONO },
  piRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    backgroundColor: '#FFF1D6',
    borderWidth: 1,
    borderColor: '#111111',
  },
  piHead: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: '#111111', ...FONT_MONO },
  piSub: { fontSize: 10, fontWeight: '500', color: '#7A4B00', ...FONT_MONO },
  msgBar: { borderWidth: 1, borderColor: '#111111', backgroundColor: '#FFE9E6', padding: 10 },
  msgBarLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: '#111111', ...FONT_MONO },
  fairBox: { borderWidth: 1, borderColor: '#111111', backgroundColor: '#F4F4F2', padding: 10 },
  fairText: { fontSize: 11.5, color: '#111111', lineHeight: 17, ...FONT_MONO },
  timeline: { borderTopWidth: 1, borderTopColor: '#111111' },
  tlRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#111111',
  },
  tlLeft: { width: 132, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tlStep: { fontSize: 14, fontWeight: '900', color: '#111111', ...FONT_DISPLAY },
  tlWeekBox: { borderWidth: 1, borderColor: '#111111', borderRadius: 2, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: '#F4F4F2' },
  tlWeekText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4, color: '#111111', ...FONT_MONO },
});
