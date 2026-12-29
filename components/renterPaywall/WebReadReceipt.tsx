/**
 * Web chat read receipt ("Sent" / "Read") under my own 1:1 messages. Elite extra of the paid renter plans; web shows it only
 * while the switch is ON (web had no receipts before). Group chats keep their existing read_by behavior.
 */
import React from 'react';
import { View, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { palette } from '../../constants/tokens';
const READ = palette.coral;
const SENT = '#9CA3AF';

/** CTO-63 (Dec 11): read receipts are free for everyone. Shown on 1:1 messages once loaded. */
export function webReceiptsVisible(_enabled: boolean, isGroup: boolean, loading: boolean, _eliteLocked: boolean): boolean {
  return !isGroup && !loading;
}

export function isMessageRead(m: { read?: boolean | null; read_at?: string | null }): boolean {
  return m.read === true || !!m.read_at;
}

export function WebReadReceipt({ read }: { read: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} testID={read ? 'web-receipt-read' : 'web-receipt-sent'} accessibilityLabel={read ? 'Read' : 'Sent'}>
      <Feather name="check" size={11} color={read ? READ : SENT} />
      {read ? <Feather name="check" size={11} color={READ} style={{ marginLeft: -6 }} /> : null}
      <Text style={{ fontSize: 11, color: read ? READ : SENT, marginLeft: 2, fontWeight: read ? '700' : '400' }}>{read ? 'Read' : 'Sent'}</Text>
    </View>
  );
}
