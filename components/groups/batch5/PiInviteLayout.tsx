import React from 'react';
import { Platform, View } from 'react-native';
import { PrivateRNImage as Image } from '../../PrivateImage';
import { B5Page, B5TwoCol } from './Batch5Page';
import {
  B5, B5Avatar, B5Badge, B5Button, B5ButtonRow, B5Card, B5Chips, B5Divider, B5Flex, B5H1, B5H2, B5Link, B5MemberRow, B5Muted,
  B5RowBetween, B5RowStart, B5SectionLabel, B5Strong, useB5Desktop,
} from './Batch5UI';

export interface PiInvitePerson {
  id: string;
  name: string;
  initials: string;
  meta?: string | null;
  status?: 'accepted' | 'invited' | 'declined' | null;
  onReport?: () => void;
}

export interface PiInviteLayoutProps {
  variant?: 'pi' | 'ai' | 'company';
  title: string;
  headerTitle?: string;
  subtitle?: string | null;
  hoursLeft?: number | null;
  compatibility?: number | null;
  chips?: (string | null | undefined)[];
  people: PiInvitePerson[];
  apartment?: { title: string; meta?: string | null; photo?: string | null } | null;
  state?: 'open' | 'not_found' | 'accepted' | 'declined' | 'expired';
  busy?: boolean;
  extended?: boolean;
  onAccept?: () => void;
  onDecline?: () => void;
  onExtend?: () => void;
  onOpenGroup?: () => void;
  onBackToGroups?: () => void;
  testID?: string;
}

function countdownLabel(h: number) {
  if (h <= 0) return 'Expired';
  if (h < 1) return 'Under 1h left';
  return Math.round(h) + 'h left';
}

/** R17 — one shared D3 layout for Pi / AI / Company group invites (Batch 5). */
export function PiInviteLayout(p: PiInviteLayoutProps) {
  const desktop = useB5Desktop();
  const variant = p.variant || 'pi';
  const header = p.headerTitle || (variant === 'company' ? 'Group invite' : 'Pi Group Invite');
  const state = p.state || 'open';

  if (state !== 'open') {
    const copy = state === 'accepted'
      ? { t: "You're in this group", d: 'Open your group to start planning together.' }
      : state === 'declined'
        ? { t: 'Invite declined', d: 'Pi will look for another match.' }
        : { t: 'Invite not found', d: 'This group may have been deleted or expired.' };
    return (
      <B5Page subTitle={header} desktopTitle={header} testID={p.testID}>
        <B5Card style={{ alignItems: 'center', padding: 32, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <B5H2>{copy.t}</B5H2>
          <B5Muted style={{ textAlign: 'center' }}>{copy.d}</B5Muted>
          {state === 'accepted' && p.onOpenGroup ? <B5Button label="Go to My Group" onPress={p.onOpenGroup} /> : null}
          {p.onBackToGroups ? <B5Button label="Back to Groups" variant="outline" onPress={p.onBackToGroups} /> : null}
        </B5Card>
      </B5Page>
    );
  }

  const urgent = p.hoursLeft != null && p.hoursLeft < 12;
  const summary = (
    <B5Card>
      <B5RowBetween>
        {variant === 'company'
          ? <B5Badge label="Host selected your group" tone="coral" />
          : <B5Badge label="✦ Pi Group Invite" tone="coral" />}
        {p.hoursLeft != null ? (
          <B5Badge
            label={countdownLabel(p.hoursLeft)}
            tone="neutral"
            style={urgent ? { backgroundColor: B5.coralTint, borderColor: B5.bannerLine } : undefined}
            textStyle={urgent ? { color: B5.link } : undefined}
          />
        ) : null}
      </B5RowBetween>
      <B5H1>{p.title}</B5H1>
      {p.subtitle ? <B5Muted>{p.subtitle}</B5Muted> : null}
      {p.compatibility != null && Number.isFinite(p.compatibility) ? (
        <View>
          <B5RowBetween style={{ marginBottom: 6 }}>
            <B5Strong>Group compatibility</B5Strong>
            <B5H2>{Math.round(p.compatibility)}% match</B5H2>
          </B5RowBetween>
          <View style={{ width: '100%', height: 8, borderRadius: 999, backgroundColor: B5.bg, overflow: 'hidden' }}>
            <View style={{ height: '100%', borderRadius: 999, backgroundColor: B5.coral, width: (Math.max(0, Math.min(100, p.compatibility)) + '%') as any }} />
          </View>
        </View>
      ) : null}
      {(p.chips || []).filter(Boolean).length ? (
        <B5Chips>
          {(p.chips || []).filter(Boolean).map((c, i) => <B5Badge key={i} label={c} tone="neutral" />)}
        </B5Chips>
      ) : null}
    </B5Card>
  );

  const apartment = p.apartment ? (
    <B5Card>
      <B5SectionLabel>The Apartment</B5SectionLabel>
      <B5RowStart>
        {p.apartment.photo ? (
          <Image source={{ uri: p.apartment.photo }} style={[{ width: 64, height: 64, borderRadius: 12 }, Platform.OS === 'web' ? ({ objectFit: 'cover', objectPosition: 'center 25%' } as any) : null]} resizeMode="cover" />
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <B5Strong>{p.apartment.title}</B5Strong>
          {p.apartment.meta ? <B5Muted>{p.apartment.meta}</B5Muted> : null}
        </View>
      </B5RowStart>
    </B5Card>
  ) : null;

  const people = (
    <B5Card>
      <B5SectionLabel>{variant === 'company' ? 'Your group' : 'Your potential roommates'}</B5SectionLabel>
      {p.people.length === 0 ? <B5Muted>No members yet.</B5Muted> : p.people.map((m, i) => (
        <B5MemberRow key={m.id || i} last={i === p.people.length - 1}>
          <B5RowStart style={{ flex: 1, minWidth: 0 }}>
            <B5Avatar initials={m.initials} tone={(i % 3) as any} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <B5Strong numberOfLines={1}>{m.name}</B5Strong>
              {m.meta ? <B5Muted>{m.meta}</B5Muted> : null}
              {m.onReport ? <B5Link label="Report or block" onPress={m.onReport} /> : null}
            </View>
          </B5RowStart>
          {m.status === 'accepted' ? <B5Badge label="Accepted" tone="ok" />
            : m.status === 'declined' ? <B5Badge label="Declined" tone="neutral" />
              : m.status === 'invited' ? <B5Badge label="Invited" tone="neutral" /> : null}
        </B5MemberRow>
      ))}
      <B5Divider />
      <B5ButtonRow>
        <B5Flex><B5Button label={p.busy ? 'Working…' : 'Accept'} onPress={p.onAccept} disabled={p.busy} full testID="pi-invite-accept" /></B5Flex>
        <B5Flex><B5Button label="Decline" variant="outline" onPress={p.onDecline} disabled={p.busy} full testID="pi-invite-decline" /></B5Flex>
      </B5ButtonRow>
      {p.onExtend && !p.extended ? (
        <View style={{ alignItems: 'center' }}>
          <B5Link label="I need more time (+24h)" onPress={p.onExtend} testID="pi-invite-extend" />
        </View>
      ) : null}
    </B5Card>
  );

  return (
    <B5Page subTitle={header} desktopTitle={header} testID={p.testID}>
      {desktop ? (
        <B5TwoCol left={<View style={{ gap: 16 }}>{apartment}{summary}</View>} right={people} />
      ) : (
        <View style={{ gap: 14 }}>{apartment}{summary}{people}</View>
      )}
    </B5Page>
  );
}
