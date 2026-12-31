/**
 * D3 Tour Request Card (Batch 4 Spec — R22 / 03-thread-390.png).
 *
 * Rendered ONLY for existing chat messages with message_type === 'visit_request'
 * (from the existing visit_request inquiry flow). Does NOT introduce any new tour booking flow.
 */
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '../VectorIcons';

const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : undefined;
const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;

export function formatTourRequestTimeEST(meta: any): string {
  const dateStr = meta?.proposed_date || meta?.date || meta?.tour_time || meta?.tourTime;
  const timeStr = meta?.proposed_time || meta?.time;
  const clock = (raw: any) => {
    const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return String(raw || '');
    let h = Number(m[1]);
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return `${h}:${m[2]} ${suffix}`;
  };
  if (dateStr) {
    const rawDate = String(dateStr);
    const dt = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(rawDate + 'T12:00:00Z') : new Date(rawDate);
    if (!Number.isNaN(dt.getTime())) {
      try {
        const day = dt.toLocaleDateString('en-US', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          timeZone: 'America/New_York',
        });
        if (timeStr) return `${day} · ${clock(timeStr)} EST`;
        const tm = dt.toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'America/New_York',
        });
        return `${day} · ${tm} EST`;
      } catch {
        return timeStr ? `${dateStr} · ${clock(timeStr)} EST` : String(dateStr);
      }
    }
    return timeStr ? `${dateStr} · ${clock(timeStr)} EST` : String(dateStr);
  }
  return timeStr ? `${clock(timeStr)} EST` : 'Requested time';
}

export function ChatTourRequestCard({
  message,
  currentUserId,
  busy = false,
  onConfirm,
  onReschedule,
}: {
  message: { id: string; sender_id?: string; senderId?: string; metadata?: any };
  currentUserId: string;
  busy?: boolean;
  onConfirm?: (messageId: string) => void;
  onReschedule?: (messageId: string, metadata: any) => void;
}) {
  const meta = message.metadata || {};
  const status = String(meta.status || 'pending').toLowerCase();
  const senderId = message.sender_id || message.senderId;
  const isRecipient = !!currentUserId && senderId !== currentUserId;
  const showActions = status === 'pending' && isRecipient && (!!onConfirm || !!onReschedule);
  const when = formatTourRequestTimeEST(meta);

  const statusLabel =
    status === 'confirmed' || status === 'accepted'
      ? 'Confirmed'
      : status === 'declined'
      ? 'Declined'
      : 'Pending response';

  return (
    <View style={s.card} testID={`chat-tour-request-${message.id}`}>
      <View style={s.headRow}>
        <Feather name="calendar" size={18} color="#111111" />
        <Text style={s.title}>Tour request</Text>
      </View>
      <Text style={s.when}>{when}</Text>
      {showActions ? (
        <View style={s.actions}>
          {onConfirm ? (
            <Pressable
              onPress={() => onConfirm(message.id)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Confirm tour request"
              testID={`tour-request-confirm-${message.id}`}
              style={({ focused }: any) => [s.confirmBtn, busy ? s.disabled : null, focused ? s.focus : null]}
            >
              <Text style={s.confirmText}>Confirm</Text>
            </Pressable>
          ) : null}
          {onReschedule ? (
            <Pressable
              onPress={() => onReschedule(message.id, meta)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Reschedule tour request"
              testID={`tour-request-reschedule-${message.id}`}
              style={({ focused }: any) => [s.rescheduleBtn, busy ? s.disabled : null, focused ? s.focus : null]}
            >
              <Text style={s.rescheduleText}>Reschedule</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Text style={s.status}>{statusLabel}</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    padding: 14,
    gap: 8,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    fontFamily: HEADING,
  },
  when: {
    fontSize: 14,
    color: '#4A4F55',
    lineHeight: 20,
    fontFamily: BODY,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#FF5A4A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    fontFamily: BODY,
  },
  rescheduleBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  rescheduleText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    fontFamily: BODY,
  },
  disabled: {
    opacity: 0.5,
  },
  status: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4A4F55',
    fontFamily: BODY,
  },
  focus: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineColor: '#111111',
    outlineOffset: 2,
  } as any,
});

export default ChatTourRequestCard;
