/**
 * Shared chat thread pieces (Batch 4, R22). One thread look for renters and hosts,
 * 1:1 and group chats, on mobile web, desktop web, iOS and Android.
 *
 * Batch 5 group chat should import from this file rather than restyling bubbles.
 * Screens keep their own data loading, sending, report and block wiring.
 */
import React from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps, type ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MSG_PI_A11Y } from '../../constants/messagesCopy';
import { M3, MessagesAvatar, VerifiedIcon, IconButton, type ThreadMenuItem } from './MessagesD3';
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

/** 64px thread header shared by every chat screen. */
export function SharedThreadHeader({
  name: rawName, subtitle, avatarUrl, showBack = true, onBack, onPi, onMenu, menuOpen,
  loading = false, verified = false, onProfile, profileDisabled, profileLabel, profileTestID,
  backTestID = 'shared-thread-back', menuTestID = 'shared-thread-menu', menuLabel = 'More options',
  topInset = 0, below,
}: {
  name: React.ReactNode;
  subtitle?: React.ReactNode;
  avatarUrl?: string | null;
  showBack?: boolean;
  onBack?: () => void;
  onPi?: () => void;
  onMenu?: () => void;
  menuOpen?: boolean;
  loading?: boolean;
  verified?: boolean;
  onProfile?: () => void;
  profileDisabled?: boolean;
  profileLabel?: string;
  profileTestID?: string;
  backTestID?: string;
  menuTestID?: string;
  menuLabel?: string;
  topInset?: number;
  below?: React.ReactNode;
}) {
  const name = rawName;
  const { width } = useWindowDimensions();
  const compact = width <= 359;
  const identity = (
    <>
      {loading ? <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: M3.avatarBg }} accessibilityLabel="Loading conversation" />
        : <MessagesAvatar uri={avatarUrl} name={typeof name === 'string' ? name : '?'} size={40} />}
      <View style={s.headerText}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
          {loading ? <View style={{ width: 120, height: 14, borderRadius: 7, backgroundColor: M3.avatarBg }} />
            : <Text style={[s.headerName, { flexShrink: 1 }]} numberOfLines={1} ellipsizeMode="tail">{name}</Text>}
          {!loading && verified ? <VerifiedIcon verified /> : null}
        </View>
        {!loading && subtitle ? (
          typeof subtitle === 'string' ? <Text style={s.headerSub} numberOfLines={1}>{subtitle}</Text> : subtitle
        ) : null}
      </View>
    </>
  );
  return (
    <View testID="chat-header" style={{ backgroundColor: '#FFFFFF', paddingTop: topInset }}>
      <View style={s.header}>
        {showBack ? <IconButton icon="chevron-left" label="Back" onPress={onBack || (() => {})} testID={backTestID} /> : null}
        {onProfile ? (
          <Pressable onPress={onProfile} disabled={profileDisabled} accessibilityRole="button" accessibilityLabel={profileLabel} testID={profileTestID || 'chat-view-profile'}
            style={{ flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {identity}
          </Pressable>
        ) : <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>{identity}</View>}
        {onPi ? (
          <Pressable onPress={onPi} accessibilityRole="button" accessibilityLabel={MSG_PI_A11Y} testID="chat-pi-pill"
            style={{ height: 36, minWidth: compact ? 36 : 0, paddingHorizontal: compact ? 0 : 14, borderRadius: 999, backgroundColor: '#FF5A4A', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0 }}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" /></Svg>
            {compact ? null : <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111', fontFamily: BODY }}>Pi</Text>}
          </Pressable>
        ) : null}
        {onMenu ? <IconButton icon="more-horizontal" label={menuLabel} onPress={onMenu} testID={menuTestID} expanded={menuOpen} /> : null}
      </View>
      {below}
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

export function SharedThreadSendIcon() {
  return <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" /></Svg>;
}

export const SharedThreadInput = React.forwardRef<TextInput, TextInputProps>(function SharedThreadInput(
  { style, ...props }, ref,
) {
  return <TextInput ref={ref} placeholder="Write a message…" placeholderTextColor="#4A4F55" {...props}
    style={[s.input, props.multiline ? { height: undefined, minHeight: 44, maxHeight: 100 } : null, style]} />;
});

export function SharedThreadSendButton({ style, children, ...props }: React.ComponentProps<typeof Pressable>) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Send" {...props} style={[s.send, style as any]}>
      {children || <SharedThreadSendIcon />}
    </Pressable>
  );
}

export function SharedThreadAttachButton({ onPress, disabled, loading }: { onPress: () => void; disabled?: boolean; loading?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel="Add attachment" style={s.attach} testID="shared-thread-attach">
      {loading ? <ActivityIndicator size="small" color="#111111" /> : (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth={1.8} strokeLinecap="round"><Path d="M12 5v14M5 12h14" /></Svg>
      )}
    </Pressable>
  );
}

type ComposerProps = {
  children?: React.ReactNode;
  bottomPadding?: number;
  value?: string;
  onChangeText?: (t: string) => void;
  onSend?: () => void;
  onAttach?: () => void;
  sending?: boolean;
  placeholder?: string;
};

/** One composer for web and native. Screens with mentions, replies or voice pass their controls as children. */
export function SharedThreadComposer({
  children, bottomPadding, value = '', onChangeText, onSend, onAttach, sending,
  placeholder = 'Write a message…',
}: ComposerProps) {
  const disabled = !value.trim() || !!sending;
  return (
    <View style={[s.composer, bottomPadding !== undefined ? { paddingBottom: bottomPadding } : null]}
      testID={children !== undefined ? 'chat-composer' : 'shared-thread-composer'}>
      {children !== undefined ? children : (
        <>
          {onAttach ? <SharedThreadAttachButton onPress={onAttach} /> : null}
          <SharedThreadInput value={value} onChangeText={onChangeText} placeholder={placeholder} accessibilityLabel={placeholder}
            onSubmitEditing={onSend} testID="shared-thread-input" />
          <SharedThreadSendButton onPress={onSend} disabled={disabled} style={disabled ? { opacity: 0.5 } : null} testID="shared-thread-send" />
        </>
      )}
    </View>
  );
}

/** Shared root layout containing the header, message history and composer. */
export function SharedThread({ style, children, ...props }: ViewProps) {
  return <View testID="shared-thread" {...props} style={[style, s.thread]}>{children}</View>;
}

export function SharedThreadKeyboard(props: React.ComponentProps<typeof KeyboardAvoidingView>) {
  return <KeyboardAvoidingView testID="shared-thread" {...props} style={[props.style, s.thread]} />;
}

export function SharedThreadTyping({ name }: { name?: string | null }) {
  return (
    <View style={s.typing} testID="chat-typing" accessible accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {[0, 1, 2].map((i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#4A4F55' }} />)}
      </View>
      <Text style={{ fontSize: 14, color: '#4A4F55', fontFamily: BODY }}>{((name || 'Someone').split(' ')[0]) + ' is typing…'}</Text>
    </View>
  );
}

export const sharedThreadInputStyle = {
  flex: 1,
  minWidth: 0,
  height: 44,
  paddingHorizontal: 14,
  paddingVertical: 8,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: '#CBD0D6',
  backgroundColor: '#FFFFFF',
  fontSize: 16,
  color: '#111111',
  fontFamily: BODY,
  ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
} as const;

const s = StyleSheet.create({
  thread: { flex: 1, minHeight: 0, minWidth: 0, backgroundColor: '#F2F3F5' },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: '100%',
  },
  bubbleOut: { backgroundColor: '#FFF1EF', borderColor: 'rgba(255,90,74,0.28)' },
  bubbleIn: { backgroundColor: '#FFFFFF', borderColor: 'rgba(17,17,17,0.08)' },
  tailOut: { borderBottomRightRadius: 6 },
  tailIn: { borderBottomLeftRadius: 6 },
  bubbleText: { color: '#111111', fontSize: 15, lineHeight: 22, fontFamily: BODY },
  receipt: { color: '#4A4F55', fontSize: 14, textAlign: 'right', alignSelf: 'flex-end', marginTop: 2, fontFamily: BODY },
  header: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 8,
    paddingRight: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(17,17,17,0.08)',
  },
  headerText: { flex: 1, minWidth: 0 },
  headerName: { color: '#111111', fontSize: 16, fontWeight: '700', fontFamily: HEADING },
  headerSub: { color: '#4A4F55', fontSize: 14, lineHeight: 20, fontFamily: BODY },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: 'rgba(17,17,17,0.08)',
  },
  attach: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  input: sharedThreadInputStyle,
  send: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  typing: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
});

export function SharedThreadReceiptText({ text }: { text: string }) {
  return <Text style={s.receipt} testID="chat-receipt">{text}</Text>;
}

export default SharedThreadBubble;
