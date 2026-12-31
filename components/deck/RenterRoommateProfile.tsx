import React from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { DeckBookmark, type DeckActionRowProps, type DeckProfileMenuItem } from './SharedDeckCard';
import { DeckProfilePanel, deckPanelStyles } from './DeckPanels';

export interface RenterProfileData {
  id: string;
  name: string;
  photos: string[];
  budget?: string | null;
  moveIn?: string | null;
  location?: string | null;
  commute?: string | null;
  bio?: string | null;
  tags?: string[];
  insights?: string[];
  personal?: string[];
}

export function RenterRoommateProfile({ visible, data, host = false, saved, reducedMotion, onToggleSave, onClose, menuItems, overlay, actions, onMessage, extras, onOpenFull }: {
  visible: boolean;
  data: RenterProfileData | null;
  host?: boolean;
  saved: boolean;
  reducedMotion: boolean;
  onToggleSave: () => void;
  onClose: () => void;
  menuItems: DeckProfileMenuItem[];
  overlay?: React.ReactNode;
  actions: DeckActionRowProps | null;
  onMessage?: () => void;
  extras?: React.ReactNode;
  onOpenFull?: () => void;
}) {
  const { width } = useWindowDimensions();
  const name = data ? (data.name || 'Roommate').trim().split(' ')[0] : 'Profile';
  const link = (label: string, fn: () => void, id: string) => (
    <Pressable key={id} accessibilityRole="button" testID={id} onPress={fn}
      style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)' }}>
      <Text style={[deckPanelStyles.text, { fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
  const moveIn = data?.moveIn ? (/^move-in/i.test(data.moveIn) ? data.moveIn : 'Move-in ' + data.moveIn) : '';
  return (
    <DeckProfilePanel
      visible={visible && !!data}
      title={name}
      onClose={onClose}
      reducedMotion={reducedMotion}
      testID="renter-roommate-profile-panel"
      bookmark={data ? <DeckBookmark key={data.id} firstName={name} saved={saved} onToggle={onToggleSave} reducedMotion={reducedMotion} testID="renter-profile-shortlist-btn" /> : null}
      menuItems={menuItems}
      footer={actions}
      overlay={overlay}
    >
      {data ? (
        <>
          {data.photos.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {data.photos.map((p, i) => (
                <Image key={i + p} source={{ uri: p }} resizeMode="cover"
                  style={{ width: Math.min(width - 40, Platform.OS === 'web' && width >= 1024 ? 440 : 480), height: 240, borderRadius: 12 }} />
              ))}
            </ScrollView>
          ) : null}
          <View>
            <Text style={[deckPanelStyles.heading, { fontSize: 22, fontWeight: '800' }]}>{name}</Text>
            <Text style={deckPanelStyles.text}>{[data.budget, moveIn].filter(Boolean).join(' · ')}</Text>
          </View>
          {data.insights?.length ? (
            <View style={deckPanelStyles.insight}>
              <Text style={deckPanelStyles.heading}>π Profile insights</Text>
              {data.insights.slice(0, 4).map((x, i) => <Text key={i} style={deckPanelStyles.text}>{x}</Text>)}
            </View>
          ) : null}
          <View testID="renter-profile-about">
            <Text style={deckPanelStyles.heading}>About</Text>
            {!host && data.personal?.length ? <Text style={[deckPanelStyles.text, { color: '#4B5563', fontWeight: '500' }]}>{data.personal.join(' · ')}</Text> : null}
            {data.bio ? <Text style={deckPanelStyles.text}>{data.bio}</Text> : null}
          </View>
          {data.tags?.length ? (
            <View>
              <Text style={deckPanelStyles.heading}>Lifestyle & habits</Text>
              <Text style={deckPanelStyles.text}>{data.tags.join(' · ')}</Text>
            </View>
          ) : null}
          {data.location || data.commute ? (
            <View>
              <Text style={deckPanelStyles.heading}>Neighborhoods & commute</Text>
              {data.location ? <Text style={deckPanelStyles.text}>{data.location}</Text> : null}
              {data.commute ? <Text style={deckPanelStyles.text}>{data.commute}</Text> : null}
            </View>
          ) : null}
          {extras}
          {onMessage ? link('Message ' + name, onMessage, 'renter-profile-message-btn') : null}
          {onOpenFull ? link('Open full profile page', onOpenFull, 'renter-profile-full-page') : null}
        </>
      ) : null}
    </DeckProfilePanel>
  );
}

export const deckRailStyles = {
  row: { width: '100%' as const, flexDirection: 'row' as const, alignItems: 'flex-start' as const, justifyContent: 'center' as const, gap: 24 },
  main: { flex: 1, maxWidth: 560, minWidth: 0 },
  rail: { width: 320, gap: 16 },
  desktopRow: { width: 712, maxWidth: '100%' as const, alignSelf: 'center' as const, flexDirection: 'row' as const, alignItems: 'flex-start' as const, justifyContent: 'center' as const, gap: 24 },
  desktopMain: { width: 368, maxWidth: 368, minWidth: 0, flexShrink: 1 },
  desktopRail: { width: 320, flexShrink: 0, gap: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', gap: 8 },
  person: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8, minHeight: 44 },
};
