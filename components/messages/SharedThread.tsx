/**
 * Shared chat thread pieces (Batch 4, R22). One thread look for renters and hosts,
 * 1:1 and group chats, on mobile web, desktop web, iOS and Android.
 *
 * Batch 5 group chat should import from this file rather than restyling bubbles.
 * Screens keep their own data loading, sending, report and block wiring.
 */
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '../VectorIcons';
import { M3, MessagesAvatar, PiPill, IconButton, type ThreadMenuItem } from './MessagesD3';
import { SharedProfileChatCard, extractSharedProfileCard, type SharedProfileCardData } from './SharedProfileChatCard';
import { ChatTourRequestCard } from './ChatTourRequestCard';

export { SharedProfileChatCard, extractSharedProfileCard, ChatTourRequestCard };
export type { SharedProfileCardData };

const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;
const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : undefined;

/** Outgoing bubble: #FFF1EF tint, #111111 ink. Incoming: white with hairline. */
export function SharedThreadBubble({
  mine,
  lastInRun = true,
  children,
  testID,
}: {
  mine: boolean;
  lastInRun?: boolean;
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <View
      testID={testID || (mine ? 'shared-thread-bubble-out' : 'shared-thread-bubble-in')}
      style={[
        s.bubble,
        mine ? s.bubbleOut : s.bubbleIn,
        lastInRun ? (mine ? s.tailOut : s.tailIn) : null,
      ]}
    >
      {typeof children === 'string' ? <Text style={s.bubbleText}>{children}</Text> : children}
    </View>
  );
}

export function SharedThreadReceipt({ read, time }: { read: boolean; time: string }) {
  if (!time) return null;
  return (
    <Text style={s.receipt} testID="shared-thread-receipt">
      {(read ? 'Seen · ' : 'Sent · ') + time}
    </Text>
  );
}

/** 64px thread header. Back is hidden on desktop two-pane layouts by passing showBack=false. */
export function SharedThreadHeader({
  name,
  subtitle,
  avatarUrl,
  showBack = true,
  onBack,
  onPi,
  onMenu,
  menuOpen,
}: {
  name: string;
  subtitle?: string | null;
  avatarUrl?: string | null;
  showBack?: boolean;
  onBack?: () => void;
  onPi?: () => void;
  onMenu?: () => void;
  menuOpen?: boolean;
}) {
  return (
    <View style={s.header} testID="shared-thread-header">
      {showBack ? (
        <IconButton icon="chevron-left" label="Back" onPress={onBack || (() => {})} testID="shared-thread-back" />
      ) : null}
      <MessagesAvatar uri={avatarUrl} name={name} size={40} />
      <View style={s.headerText}>
        <Text style={s.headerName} numberOfLines={1}>{name}</Text>
        {subtitle ? <Text style={s.headerSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {onPi ? <PiPill onPress={onPi} /> : null}
      {onMenu ? (
        <IconButton icon="more-horizontal" label="More options" onPress={onMenu} testID="shared-thread-menu" expanded={menuOpen} />
      ) : null}
    </View>
  );
}

/**
 * Menu rows from the Batch 4 spec: Shared media, Report, Block user (not groups),
 * Leave group (groups only). Callers supply the existing handlers.
 */
export function sharedThreadMenuItems(opts: {
  isGroup: boolean;
  onSharedMedia: () => void;
  onReport: () => void;
  onBlock?: () => void;
  onLeaveGroup?: () => void;
}): ThreadMenuItem[] {
  const items: ThreadMenuItem[] = [
    { id: 'media', label: 'Shared media', icon: 'image', onPress: opts.onSharedMedia },
    { id: 'report', label: 'Report', icon: 'flag', destructive: true, onPress: opts.onReport },
  ];
  if (!opts.isGroup && opts.onBlock) {
    items.push({ id: 'block', label: 'Block user', icon: 'slash', destructive: true, onPress: opts.onBlock });
  }
  if (opts.isGroup && opts.onLeaveGroup) {
    items.push({ id: 'leave', label: 'Leave group', icon: 'log-out', destructive: true, onPress: opts.onLeaveGroup });
  }
  return items;
}

/** True only for messages the existing visit-request flow already wrote into chat. */
export function isExistingTourRequestMessage(message: { message_type?: string | null; messageType?: string | null }): boolean {
  const t = String(message?.message_type || message?.messageType || '').toLowerCase();
  return t === 'visit_request';
}

export function SharedThreadComposer({
  value,
  onChangeText,
  onSend,
  onAttach,
  sending,
  placeholder = 'Write a message…',
}: {
  value: string;
  onChangeText: (t: string) => void;
  onSend: () => void;
  onAttach?: () => void;
  sending?: boolean;
  placeholder?: string;
}) {
  const disabled = !value.trim() || !!sending;
  return (
    <View style={s.composer} testID="shared-thread-composer">
      {onAttach ? (
        <Pressable onPress={onAttach} accessibilityRole="button" accessibilityLabel="Add attachment" style={s.attach} testID="shared-thread-attach">
          <Feather name="plus" size={20} color={M3.ink} />
        </Pressable>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#4A4F55"
        accessibilityLabel={placeholder}
        style={s.input}
        testID="shared-thread-input"
      />
      <Pressable
        onPress={onSend}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Send"
        style={[s.send, disabled ? { opacity: 0.5 } : null]}
        testID="shared-thread-send"
      >
        <Feather name="send" size={18} color={M3.ink} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1,
    maxWidth: '100%',
  },
  bubbleOut: { backgroundColor: '#FFF1EF', borderColor: 'rgba(255,90,74,0.22)' },
  bubbleIn: { backgroundColor: '#FFFFFF', borderColor: 'rgba(17,17,17,0.08)' },
  tailOut: { borderBottomRightRadius: 6 },
  tailIn: { borderBottomLeftRadius: 6 },
  bubbleText: { color: '#111111', fontSize: 15, lineHeight: 21, fontFamily: BODY },
  receipt: { color: '#4A4F55', fontSize: 14, textAlign: 'right', marginTop: 4, fontFamily: BODY },
  header: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(17,17,17,0.08)',
  },
  headerText: { flex: 1, minWidth: 0 },
  headerName: { color: '#111111', fontSize: 16, fontWeight: '800', fontFamily: HEADING },
  headerSub: { color: '#4A4F55', fontSize: 14, fontFamily: BODY },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: 'rgba(17,17,17,0.08)',
  },
  attach: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    backgroundColor: '#F2F3F5',
    fontSize: 16,
    color: '#111111',
    fontFamily: BODY,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FF5A4A',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default SharedThreadBubble;
