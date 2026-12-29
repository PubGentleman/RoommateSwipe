import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import {
  respondSuperMessage,
  type SentSuperMessageItem,
  type SuperMessageRequestItem,
} from '../../services/superMessageService';

const CORAL = '#FF5A4A';
const PALE_CORAL = '#FFE9E6';
const INK = '#111111';
const MUTED = '#5F6368';
const BORDER = '#E5E7EB';
const ERR = '#D93025';

const REPORT_REASONS = [
  'Harassment or unwanted contact',
  'Spam, scam or payment request',
  'Discriminatory language',
  'Contact details or external links',
  'Other',
];

export interface SuperMessageRequestsPanelProps {
  requests: SuperMessageRequestItem[];
  undeliveredSent?: SentSuperMessageItem[];
  loading?: boolean;
  onRefresh: () => void;
  onOpenChat: (matchId: string, senderName: string) => void;
}

export function SuperMessageRequestsPanel({
  requests,
  undeliveredSent = [],
  loading = false,
  onRefresh,
  onOpenChat,
}: SuperMessageRequestsPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<SuperMessageRequestItem | null>(null);
  const [reportTarget, setReportTarget] = useState<SuperMessageRequestItem | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');

  const selected = requests.find((r) => r.id === selectedId) ?? null;

  const runAction = async (
    item: SuperMessageRequestItem,
    action: 'reply' | 'ignore' | 'block' | 'report',
    extra?: { reason?: string; details?: string }
  ) => {
    setBusyAction(action);
    try {
      const res = await respondSuperMessage({
        superMessageId: item.id,
        action,
        reportReason: extra?.reason,
        reportDetails: extra?.details,
      });
      if (res.ok) {
        setSelectedId(null);
        setConfirmBlock(null);
        setReportTarget(null);
        setReportDetails('');
        onRefresh();
        if (action === 'reply' && res.matchId) {
          onOpenChat(res.matchId, item.senderName);
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && requests.length === 0) {
    return (
      <View style={st.center}>
        <ActivityIndicator color={CORAL} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }} testID="super-message-requests-panel">
      {selected ? (
        <ScrollView contentContainerStyle={st.detailWrap} testID="super-message-request-detail">
          <Pressable onPress={() => setSelectedId(null)} style={st.backBtn}>
            <Feather name="arrow-left" size={18} color={INK} />
            <Text style={st.backText}>All requests</Text>
          </Pressable>

          <View style={st.senderHeader}>
            {selected.senderAvatar ? (
              <Image source={{ uri: selected.senderAvatar }} style={st.avatarLg} />
            ) : (
              <View style={[st.avatarLg, st.avatarFallback]}>
                <Feather name="user" size={20} color={INK} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={st.senderName}>{selected.senderName}</Text>
              <Text style={st.mutedText}>
                {[
                  selected.senderNeighborhood,
                  selected.senderMoveIn ? `Move-in: ${selected.senderMoveIn}` : null,
                  selected.recipientGroupName ? `To ${selected.recipientGroupName}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || (selected.senderRole === 'host' ? 'Host' : 'Renter')}
              </Text>
            </View>
            <View style={st.pill}>
              <Feather name="star" size={13} color={CORAL} />
              <Text style={st.pillText}>{SUPER_MESSAGE_COPY.superMessagePill}</Text>
            </View>
          </View>

          <Text style={st.recipientLabel} testID="super-request-recipient-label">
            {SUPER_MESSAGE_COPY.recipientLabel(selected.senderName)}
          </Text>

          <View style={st.noteCard}>
            <Text style={selected.note.trim() ? st.noteText : st.mutedItalic} testID="super-request-note">
              {selected.note.trim() ? selected.note : SUPER_MESSAGE_COPY.sentWithoutNote}
            </Text>
          </View>

          {selected.listingTitle ? (
            <View style={st.listingCard} testID="super-request-listing">
              {selected.listingPhoto ? (
                <Image source={{ uri: selected.listingPhoto }} style={st.listingThumb} />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={st.listingTitle}>{selected.listingTitle}</Text>
                <Text style={st.mutedText}>
                  {[
                    selected.listingNeighborhood,
                    selected.listingRent ? `$${selected.listingRent.toLocaleString()}/mo` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={st.actionRow}>
            <Pressable
              onPress={() => runAction(selected, 'reply')}
              disabled={busyAction !== null}
              style={[st.primaryBtn, { flex: 1 }]}
              testID="super-req-reply-btn"
            >
              <Text style={st.primaryBtnText}>{busyAction === 'reply' ? 'Opening...' : 'Reply'}</Text>
            </Pressable>
            <Pressable
              onPress={() => runAction(selected, 'ignore')}
              disabled={busyAction !== null}
              style={[st.outlineBtn, { flex: 1 }]}
              testID="super-req-ignore-btn"
            >
              <Text style={st.outlineBtnText}>Ignore</Text>
            </Pressable>
          </View>

          <View style={[st.actionRow, { marginTop: 8 }]}>
            <Pressable
              onPress={() => setConfirmBlock(selected)}
              disabled={busyAction !== null}
              style={[st.outlineBtn, { flex: 1 }]}
              testID="super-req-block-btn"
            >
              <Text style={st.outlineBtnText}>Block</Text>
            </Pressable>
            <Pressable
              onPress={() => setReportTarget(selected)}
              disabled={busyAction !== null}
              style={[st.outlineBtn, { flex: 1 }]}
              testID="super-req-report-btn"
            >
              <Text style={[st.outlineBtnText, { color: ERR }]}>Report</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={st.listWrap}>
          {requests.length === 0 ? (
            <View style={st.emptyBox}>
              <Feather name="star" size={24} color={CORAL} />
              <Text style={st.emptyTitle}>No Super message requests yet</Text>
              <Text style={st.mutedText}>
                When someone sends you a Super message before matching, it will appear here.
              </Text>
            </View>
          ) : (
            requests.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setSelectedId(item.id)}
                style={st.rowCard}
                testID={`super-request-row-${item.id}`}
              >
                {item.senderAvatar ? (
                  <Image source={{ uri: item.senderAvatar }} style={st.avatar} />
                ) : (
                  <View style={[st.avatar, st.avatarFallback]}>
                    <Feather name="user" size={18} color={INK} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <View style={st.rowTop}>
                    <Text style={st.senderName} numberOfLines={1}>
                      {item.senderName}
                    </Text>
                    <View style={st.pill}>
                      <Feather name="star" size={12} color={CORAL} />
                      <Text style={st.pillText}>{SUPER_MESSAGE_COPY.superMessagePill}</Text>
                    </View>
                  </View>
                  <Text style={st.mutedText} numberOfLines={1}>
                    {item.listingTitle || item.recipientGroupName || (item.senderRole === 'host' ? 'Host' : 'Renter')}
                  </Text>
                  <Text style={st.previewText} numberOfLines={2}>
                    {item.note.trim() ? item.note : SUPER_MESSAGE_COPY.sentWithoutNote}
                  </Text>
                </View>
              </Pressable>
            ))
          )}

          {undeliveredSent.length > 0 ? (
            <View style={{ marginTop: 16, gap: 8 }}>
              {undeliveredSent.map((u) => (
                <View key={u.id} style={st.returnedRow} testID="super-returned-row">
                  <Feather name="rotate-ccw" size={16} color={MUTED} />
                  <Text style={st.mutedText}>{SUPER_MESSAGE_COPY.undeliveredReturned}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* Block confirmation modal */}
      <Modal visible={Boolean(confirmBlock)} transparent animationType="fade" onRequestClose={() => setConfirmBlock(null)}>
        <View style={st.modalBackdrop}>
          <View style={st.modalBox}>
            <Text style={st.modalTitle}>Block {confirmBlock?.senderName}?</Text>
            <Text style={st.mutedText}>
              This removes the request and stops future messages from them. They won't be notified.
            </Text>
            <View style={[st.actionRow, { marginTop: 16 }]}>
              <Pressable onPress={() => setConfirmBlock(null)} style={[st.outlineBtn, { flex: 1 }]}>
                <Text style={st.outlineBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => confirmBlock && runAction(confirmBlock, 'block')}
                style={[st.primaryBtn, { flex: 1 }]}
                testID="super-confirm-block-btn"
              >
                <Text style={st.primaryBtnText}>Block</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Report reason sheet */}
      <Modal visible={Boolean(reportTarget)} transparent animationType="fade" onRequestClose={() => setReportTarget(null)}>
        <View style={st.modalBackdrop}>
          <View style={st.modalBox}>
            <Text style={st.modalTitle}>Report Super message</Text>
            <Text style={st.mutedText}>Choose a reason. The sender won't be told who reported it.</Text>
            <View style={{ gap: 8, marginTop: 12 }}>
              {REPORT_REASONS.map((reason) => (
                <Pressable
                  key={reason}
                  onPress={() => setReportReason(reason)}
                  style={[st.reasonRow, reportReason === reason && st.reasonRowActive]}
                >
                  <Text style={st.reasonText}>{reason}</Text>
                  {reportReason === reason ? <Feather name="check" size={16} color={CORAL} /> : null}
                </Pressable>
              ))}
            </View>
            <TextInput
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder="Optional details"
              placeholderTextColor={MUTED}
              style={st.reportInput}
              multiline
            />
            <View style={[st.actionRow, { marginTop: 14 }]}>
              <Pressable onPress={() => setReportTarget(null)} style={[st.outlineBtn, { flex: 1 }]}>
                <Text style={st.outlineBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  reportTarget &&
                  runAction(reportTarget, 'report', { reason: reportReason, details: reportDetails })
                }
                style={[st.primaryBtn, { flex: 1 }]}
                testID="super-submit-report-btn"
              >
                <Text style={st.primaryBtnText}>Submit report</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  center: { padding: 32, alignItems: 'center', justifyContent: 'center' },
  listWrap: { padding: 16, gap: 10 },
  detailWrap: { padding: 16, gap: 12 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  backText: { fontSize: 15, fontWeight: '600', color: INK },
  rowCard: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  senderHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: PALE_CORAL },
  avatarLg: { width: 52, height: 52, borderRadius: 26, backgroundColor: PALE_CORAL },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  senderName: { fontSize: 16, fontWeight: '700', color: INK, flexShrink: 1 },
  mutedText: { fontSize: 14, lineHeight: 20, color: MUTED },
  mutedItalic: { fontSize: 14, lineHeight: 20, color: MUTED, fontStyle: 'italic' },
  previewText: { fontSize: 14, lineHeight: 20, color: INK, marginTop: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: PALE_CORAL,
  },
  pillText: { fontSize: 12, fontWeight: '600', color: INK },
  recipientLabel: { fontSize: 14, lineHeight: 20, color: MUTED },
  noteCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FAFAFA',
  },
  noteText: { fontSize: 15, lineHeight: 22, color: INK },
  listingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
  listingThumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: BORDER },
  listingTitle: { fontSize: 15, fontWeight: '600', color: INK },
  actionRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: CORAL,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: INK },
  outlineBtn: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  outlineBtnText: { fontSize: 15, fontWeight: '600', color: INK },
  emptyBox: {
    alignItems: 'center',
    padding: 32,
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: INK },
  returnedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalBox: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: INK, marginBottom: 6 },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    minHeight: 44,
  },
  reasonRowActive: { borderColor: CORAL, backgroundColor: '#FFF7F6' },
  reasonText: { fontSize: 14, color: INK },
  reportInput: {
    marginTop: 10,
    minHeight: 72,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    padding: 10,
    fontSize: 16,
    color: INK,
    textAlignVertical: 'top',
  },
});
