import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useG1Group } from '../../hooks/useG1Group';
import { areaList, budgetFigures, cardFacts, dealbreakerLine, groupForViewer, isHostView, moveInLabel, spotsLeft, isRealUserId, type G1Group } from '../../utils/groupG1';
import { firstNameOf } from '../../utils/groupCardMembers';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { listMySentSuperMessages } from '../../services/superMessageService';
import { SuperMessageComposerModal } from '../superMessage/SuperMessageComposerModal';
import { PrivateRNImage as Image } from '../PrivateImage';
import { GroupCard, DeckHelperLine } from './UnifiedCards';
import { DeckActionRow, DeckBookmark, type DeckActionRowProps } from './SharedDeckCard';
import { DeckProfilePanel, deckPanelStyles, useDeckKeyboard, useDeckReducedMotion, useLocalDeckShortlist, type LocalShortlistEntry } from './DeckPanels';
import { useDeckProfileMenu } from './DeckMenus';

export interface RenterGroupDeckCardProps {
  group: G1Group | null;
  remaining: number;
  busy?: boolean;
  canUndo: boolean;
  onPass: () => void;
  onLike: () => void;
  onUndo: () => void;
  onPassSpecific?: () => void;
  onBlocked?: () => void;
  onOpenFull?: (id: string) => void;
  mutual?: boolean;
  onJoin?: () => void;
  onMessage?: (id: string) => void;
  detailGroup?: G1Group | null;
  onCloseExternalDetail?: () => void;
  externalActions?: { liked: boolean; onLike: () => void } | null;
  keyboard?: boolean;
  wrapCard?: (card: React.ReactElement) => React.ReactNode;
}

/** Renter-facing group deck card and its detail panel, shared by web and native. */
export function RenterGroupDeckCard(p: RenterGroupDeckCardProps) {
  const { user } = useAuth() as any;
  const host = isHostView('renter', user);
  const [opened, setOpened] = useState<G1Group | null>(null);
  const selected = p.detailGroup || opened;
  const [superOpen, setSuperOpen] = useState(false);
  const [superHistory, setSuperHistory] = useState<Set<string> | null>(null);
  const flags = useMonetizationFlags();
  const reducedMotion = useDeckReducedMotion();
  const shortlist = useLocalDeckShortlist(user?.id, 'renter-groups');

  useEffect(() => {
    let alive = true;
    setSuperHistory(null);
    if (!user?.id || !flags.superMessageEnabled || host) return;
    listMySentSuperMessages()
      .then((rows) => {
        if (alive) setSuperHistory(new Set(rows
          .filter((r) => r.recipientGroupId && (r.status === 'delivered' || r.status === 'ignored'))
          .map((r) => String(r.recipientGroupId))));
      })
      .catch(() => { if (alive) setSuperHistory(null); });
    return () => { alive = false; };
  }, [user?.id, flags.superMessageEnabled, host]);

  const empty: G1Group = { id: '', name: '', members: [], memberCount: 0, maxMembers: 0, neighborhoods: [], vibes: [] };
  const base = p.group || empty;
  const live = useG1Group(base, user, { host, withFit: !host, enabled: !!p.group });
  const external = !!selected && selected.id !== p.group?.id;
  const other = useG1Group(external && selected ? selected : empty, user, { host, withFit: !host, enabled: external });
  const g = groupForViewer(live.group, host);
  const detail = external ? groupForViewer(other.group, host) : g;
  const close = () => { setOpened(null); p.onCloseExternalDetail?.(); };

  useEffect(() => { setOpened(null); }, [p.group?.id]);

  const menu = useDeckProfileMenu(
    selected ? {
      id: detail.id, name: detail.name, kind: 'group',
      blockUserIds: detail.members.filter((m) => !m.anonymous && isRealUserId(m.id)).map((m) => m.id),
    } : null,
    user?.id,
    () => {
      if (!external && p.onBlocked) p.onBlocked();
      close();
    },
  );

  const superState = (id: string | undefined): DeckActionRowProps['superState'] => {
    if (!id || host || !user?.id || !flags.superMessageEnabled || !superHistory) return 'hidden';
    return superHistory.has(id) ? 'sent' : 'available';
  };
  const closeAnd = (fn: () => void) => () => { close(); fn(); };
  const actions: DeckActionRowProps = {
    name: p.group?.name,
    firstName: p.group?.name,
    disabled: !p.group,
    busy: p.busy,
    canUndo: p.canUndo,
    onPass: closeAnd(p.onPass),
    onLike: closeAnd(() => { if (p.mutual && p.onJoin) p.onJoin(); else p.onLike(); }),
    onUndo: closeAnd(p.onUndo),
    onSuper: () => { if (superState(p.group?.id) === 'available') setSuperOpen(true); },
    superState: superState(p.group?.id),
    superDisabled: superState(p.group?.id) === 'sent' || !!p.busy,
    testIDPrefix: 'renter-groups',
    rowTestID: 'renter-groups-actions',
  };

  useDeckKeyboard(p.keyboard !== false && !shortlist.open && !menu.active && !superOpen && !p.busy, {
    onPass: p.group && !external ? actions.onPass : undefined,
    onLike: p.group && !external ? actions.onLike : undefined,
    onUndo: p.canUndo ? actions.onUndo : undefined,
    onSuper: superState(p.group?.id) === 'available' && !external ? actions.onSuper : undefined,
    onSave: p.group ? () => shortlist.toggle(selected?.id || p.group!.id) : undefined,
    onOpen: p.group && !selected ? () => setOpened(p.group) : undefined,
  });

  const budget = (x: G1Group) => {
    const f = budgetFigures(x);
    return f ? '$' + Math.round(f.combined).toLocaleString() + '/mo' : 'Budget flexible';
  };
  const members = (x: G1Group) => (x.members || []).map((m, i) => ({
    id: m.id || x.id + '-' + i,
    firstName: m.anonymous ? '' : firstNameOf(m.name),
    photo: m.anonymous ? null : m.photo,
  }));

  const composer = p.group ? (
    <SuperMessageComposerModal
      visible={superOpen}
      onClose={() => setSuperOpen(false)}
      recipientGroupId={p.group.id}
      recipientName={p.group.name}
      chargingEnabled={flags.superMessageChargingEnabled}
      openPacksWhenNoCredits
      onSent={(res) => {
        const id = p.group?.id;
        if (res.delivered && id) {
          setSuperHistory((prev) => new Set([...(prev || []), id]));
          setSuperOpen(false);
          close();
          if (p.onPassSpecific) p.onPassSpecific(); else p.onPass();
        }
      }}
    />
  ) : null;

  const detailsFor = (x: G1Group): DeckActionRowProps | React.ReactElement => {
    if (!external) return { ...actions, testIDPrefix: 'renter-group-profile', rowTestID: 'renter-group-profile-actions' };
    return {
      name: x.name, firstName: x.name,
      disabled: true,
      canUndo: false,
      onPass: () => undefined,
      onUndo: () => undefined,
      onLike: () => undefined,
      superState: 'hidden',
      testIDPrefix: 'renter-group-profile',
    };
  };

  return (
    <>
      {p.group ? (
        (() => { const card = (<>          <GroupCard
            key={g.id}
            role={host ? 'host' : 'renter'}
            testID={'group-card-' + g.id}
            viewTestID={'group-view-' + g.id}
            name={g.name}
            members={members(g)}
            openSpots={spotsLeft(g)}
            onOpen={() => setOpened(p.group)}
            match={g.match != null && g.match > 0 ? g.match : null}
            budget={budget(g)}
            moveIn={moveInLabel(g.moveIn)}
            location={areaList(g).join(', ')}
            bio={g.bio}
            tags={g.vibes}
            stacked={Math.min(2, Math.max(0, p.remaining - 1))}
            bookmark={{
              saved: shortlist.ids.has(g.id),
              onToggle: () => shortlist.toggle(g.id),
              reducedMotion,
              testID: 'renter-groups-shortlist-btn',
            }}
            extras={budgetFigures(g) ? (
              <Text style={[deckPanelStyles.text, { color: '#5F6368' }]}>{'~$' + Math.round(budgetFigures(g)!.perPerson).toLocaleString() + '/person'}</Text>
            ) : null}
          /></>); return p.wrapCard ? p.wrapCard(card) : <View>{card}</View>; })()
      ) : null}
      {p.group || p.canUndo ? (
        <>
          <DeckActionRow {...actions} />
          {p.group ? <DeckHelperLine /> : null}
          {Platform.OS === 'web' && p.group && p.keyboard !== false ? (
            <KeyboardHint />
          ) : null}
        </>
      ) : null}

      <DeckProfilePanel
        visible={!!selected}
        title={detail.name || 'Group'}
        onClose={close}
        reducedMotion={reducedMotion}
        testID="renter-group-detail-panel"
        bookmark={selected ? (
          <DeckBookmark key={detail.id} firstName={detail.name} saved={shortlist.ids.has(detail.id)}
            onToggle={() => shortlist.toggle(detail.id)} reducedMotion={reducedMotion}
            testID="renter-group-profile-shortlist-btn"
            labels={{ save: 'Save ' + detail.name + ' to Shortlist', remove: 'Remove ' + detail.name + ' from Shortlist' }} />
        ) : null}
        menuItems={menu.menuItems}
        footer={external && p.externalActions ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable accessibilityRole="button" disabled={p.externalActions.liked || p.busy}
              onPress={() => { p.externalActions!.onLike(); close(); }}
              style={{ flex: 1, minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: p.externalActions.liked ? '#F2F3F5' : '#FF5A4A' }}>
              <Text style={deckPanelStyles.heading}>{p.externalActions.liked ? 'Liked' : 'Like'}</Text>
            </Pressable>
          </View>
        ) : detailsFor(detail)}
        overlay={<>{!external ? composer : null}{menu.overlay}</>}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {detail.members.map((m, i) => (
            <View key={m.id || i} style={{ width: 96, gap: 4 }}>
              {m.photo && !m.anonymous ? <Image source={{ uri: m.photo }} style={{ width: 96, height: 96, borderRadius: 12 }} resizeMode="cover" /> :
                <View style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={deckPanelStyles.heading}>{m.anonymous ? '?' : firstNameOf(m.name).slice(0, 1)}</Text>
                </View>}
              <Text style={deckPanelStyles.text}>{m.anonymous ? 'Member' : firstNameOf(m.name)}</Text>
            </View>
          ))}
        </View>
        <Text style={deckPanelStyles.heading}>{detail.memberCount + (detail.memberCount === 1 ? ' member' : ' members') + ' · ' + spotsLeft(detail) + (spotsLeft(detail) === 1 ? ' spot open' : ' spots open')}</Text>
        {cardFacts(detail, host ? 'host' : 'swipe').map((f) => (
          <View key={f.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <Text style={[deckPanelStyles.text, { color: '#5F6368' }]}>{f.label}</Text>
            <Text style={[deckPanelStyles.text, { flexShrink: 1, textAlign: 'right' }]}>{f.value}{f.sub ? ' · ' + f.sub : ''}</Text>
          </View>
        ))}
        {detail.why ? <View style={deckPanelStyles.insight}><Text style={deckPanelStyles.heading}>π Why you match</Text><Text style={deckPanelStyles.text}>{detail.why}</Text></View> : null}
        {!host && dealbreakerLine(detail.dealbreakers) ? <Text style={deckPanelStyles.text}>{dealbreakerLine(detail.dealbreakers)}</Text> : null}
        <View testID="renter-group-detail-about">
          <Text style={deckPanelStyles.heading}>About</Text>
          <Text style={deckPanelStyles.text}>{detail.bio || 'This group has not added a description.'}</Text>
        </View>
        {!external && p.mutual && p.onJoin ? (
          <Pressable accessibilityRole="button" onPress={closeAnd(p.onJoin)} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={[deckPanelStyles.heading, { color: '#C62F28' }]}>Join group</Text>
          </Pressable>
        ) : null}
        {p.onOpenFull ? (
          <Pressable accessibilityRole="button" onPress={() => { const id = detail.id; close(); if (Platform.OS === 'ios') setTimeout(() => p.onOpenFull?.(id), 350); else p.onOpenFull?.(id); }}
            style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={[deckPanelStyles.heading, { color: '#C62F28' }]}>Open group page</Text>
          </Pressable>
        ) : null}
      </DeckProfilePanel>
      {!selected ? composer : null}
    </>
  );
}

function KeyboardHint() {
  const { width } = useWindowDimensions();
  if (width < 1024) return null;
  return <Text style={{ fontSize: 14, color: '#5F6368', textAlign: 'center', marginTop: 8 }}>← Pass · Z Undo · S Super · → Like · B Save · Enter Group</Text>;
}

export function groupShortlistEntry(g: G1Group, onOpen: () => void, onLike?: () => void, liked = false): LocalShortlistEntry {
  return {
    id: g.id, name: g.name,
    subtitle: [areaList(g).join(', '), g.memberCount + (g.memberCount === 1 ? ' member' : ' members')].filter(Boolean).join(' · '),
    onOpen, onLike, likeDisabled: liked,
  };
}
