import React, { useState } from 'react';
import { Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { notify } from '../../../screens/web/_actions';
import { B5Page } from './Batch5Page';
import {
  B5Badge, B5Button, B5ButtonRow, B5Card, B5Flex, B5H1, B5H3, B5MemberRow, B5Muted, B5RowStart, B5Strong,
} from './Batch5UI';

/** R08 — Group setup, post-creation handoff ("Group created"). Shared by web and native. */
export function GroupCreatedHandoff({ groupName, inviteCode, onInvite, onDone, shareUrl }: {
  groupId?: string;
  groupName: string;
  inviteCode?: string | null;
  onInvite: () => void;
  onDone: () => void;
  shareUrl?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const url = shareUrl || (inviteCode ? 'https://rhomeapp.io/groups/accept?code=' + inviteCode : null);
  const share = async () => {
    if (!url) { onInvite(); return; }
    try {
      await Share.share({ message: 'Join ' + groupName + ' on Rhome!\n\n' + url });
      return;
    } catch { /* fall back to copy */ }
    try {
      await Clipboard.setStringAsync(url);
      setCopied(true);
      notify('Invite link copied');
    } catch { notify('Could not share the invite link'); }
  };
  const steps = [
    ['Save apartments to a shared shortlist', 'Keep favorite NYC listings in one place'],
    ['Vote on listings together', "See your group's leading choice at a glance"],
    ['Chat with members and hosts', 'Share listings directly inside your group thread'],
  ];
  return (
    <B5Page subTitle="Group setup" desktopTitle="Group setup" testID="group-setup-created">
      <View style={{ gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <B5Card style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 16 }}>
          <B5Badge label="Group created" tone="ok" />
          <B5H1 style={{ textAlign: 'center' }}>{groupName} is live</B5H1>
          <B5Muted style={{ textAlign: 'center' }}>Share your invite link or add renters from Rhome so everyone can start searching together.</B5Muted>
          <B5ButtonRow style={{ width: '100%', marginTop: 4 }}>
            <B5Flex><B5Button label={copied ? 'Copied!' : 'Share invite link'} onPress={share} full testID="group-setup-share" /></B5Flex>
            <B5Flex><B5Button label="Invite renters" variant="outline" onPress={onInvite} full testID="group-setup-invite" /></B5Flex>
          </B5ButtonRow>
        </B5Card>
        <B5Card>
          <B5H3>Once they join, everyone can:</B5H3>
          {steps.map(([t, d], i) => (
            <B5MemberRow key={t} last={i === steps.length - 1}>
              <B5RowStart style={{ flex: 1 }}>
                <B5Badge label={String(i + 1)} tone="tint" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <B5Strong>{t}</B5Strong>
                  <B5Muted>{d}</B5Muted>
                </View>
              </B5RowStart>
            </B5MemberRow>
          ))}
        </B5Card>
        <B5Button label="Go to My Group" variant="outline" full onPress={onDone} testID="group-setup-done" />
      </View>
    </B5Page>
  );
}
