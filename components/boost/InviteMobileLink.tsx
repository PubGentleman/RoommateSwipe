import React from 'react';
import { Platform, Text, View } from 'react-native';
import { BODY, T } from './BoostKit';
import { webData } from './InviteKit';

/** Display only. Copy actions always use the original full URL. */
export function InviteMobileLink({ link, label }: { link: string; label: string }) {
  const display = link.replace(/^https:\/\//, '');
  const text = [BODY, { fontSize: 14, lineHeight: 20, color: T.ink2 }] as const;
  if (Platform.OS !== 'web') {
    return (
      <Text selectable testID="invite-mobile-link" numberOfLines={1} ellipsizeMode="middle"
        accessibilityLabel={label} aria-label={label}
        style={[...text, { minWidth: 0, maxWidth: '100%' }]}>{display}</Text>
    );
  }
  // Web only supports end ellipsis, so truncate the first part and keep the end visible.
  const head = display.slice(0, -3);
  const tail = display.slice(-3);
  const line: any = { whiteSpace: 'nowrap', overflowWrap: 'normal', wordBreak: 'normal' };
  return (
    <View role="text" aria-label={label} accessibilityLabel={label} testID="invite-mobile-link"
      style={{ flexDirection: 'row', minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}>
      <Text selectable aria-hidden numberOfLines={1} {...webData({ inviteLinkPart: 'true' })}
        style={[...text, line, { flexShrink: 1, flexGrow: 0, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } as any]}>{head}</Text>
      <Text selectable aria-hidden numberOfLines={1} {...webData({ inviteLinkPart: 'true' })}
        style={[...text, line, { flexShrink: 0 }]}>{tail}</Text>
    </View>
  );
}
