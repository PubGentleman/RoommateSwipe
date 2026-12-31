import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '../VectorIcons';
import { M3 } from './MessagesD3';
import { pickImage, takePhoto, pickDocument, uploadChatAttachment, attachmentMeta } from '../../services/chatAttachmentService';
import { sendStructuredMessage } from '../../services/messageService';
import { sendGroupMessage } from '../../services/groupService';

type Kind = 'photos' | 'camera' | 'document';

/** Composer + button (Batch 4 R22). Uses the existing chat attachment service and message writes. */
export function WebChatAttachmentButton({
  userId, matchId, groupId, disabled, onSent, onReloadGroup, onError, onShareListing,
}: {
  userId?: string;
  matchId?: string | null;
  groupId?: string | null;
  disabled?: boolean;
  onSent: (message: any, threadId: string) => void;
  onReloadGroup?: (groupId: string, threadId: string) => void;
  onError: (message: string) => void;
  onShareListing?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = useRef(false);

  const handle = async (kind: Kind) => {
    setOpen(false);
    if (!userId || !matchId || busy.current) return;
    const threadId = matchId;
    const gid = groupId || null;
    busy.current = true;
    try {
      // Start the picker directly from the click so the browser keeps the user gesture.
      const picked = kind === 'photos' ? pickImage() : kind === 'camera' ? takePhoto() : pickDocument();
      const result: any = await picked;
      if (!result || result.canceled || !result.assets || result.assets.length === 0) return;
      setUploading(true);

      const assets: any[] = result.assets;
      let type: 'image' | 'images' | 'file';
      let metadata: Record<string, any>;
      let content: string;
      if (kind === 'document') {
        const doc = assets[0];
        const a = await uploadChatAttachment(userId, doc.uri, doc.name || 'file-' + Date.now(), doc.mimeType || 'application/octet-stream');
        type = 'file';
        metadata = attachmentMeta(a);
        content = 'Sent a file: ' + a.filename;
      } else if (assets.length === 1) {
        const asset = assets[0];
        const a = await uploadChatAttachment(userId, asset.uri, asset.fileName || 'photo-' + Date.now() + '.jpg', asset.mimeType || 'image/jpeg');
        type = 'image';
        metadata = attachmentMeta(a);
        content = 'Sent a photo';
      } else {
        const images: any[] = [];
        for (let i = 0; i < assets.length; i++) {
          const asset = assets[i];
          const a = await uploadChatAttachment(userId, asset.uri, asset.fileName || 'photo-' + Date.now() + '-' + i + '.jpg', asset.mimeType || 'image/jpeg');
          images.push(attachmentMeta(a));
        }
        type = 'images';
        metadata = { images };
        content = 'Sent ' + assets.length + ' photos';
      }

      if (gid) {
        const saved = await sendGroupMessage(userId, gid, content, type, metadata);
        if (saved) {
          onSent({ id: saved.id, match_id: threadId, sender_id: saved.senderId, content: saved.content, created_at: saved.createdAt, message_type: saved.messageType || type, metadata: saved.metadata || metadata }, threadId);
        } else {
          onReloadGroup?.(gid, threadId);
        }
      } else {
        const saved = await sendStructuredMessage(userId, threadId, type, metadata, content);
        onSent(saved, threadId);
      }
    } catch (e: any) {
      onError(e?.message || (kind === 'document' ? 'Could not upload the file.' : kind === 'camera' ? 'Could not take the photo.' : 'Could not upload the image.'));
    } finally {
      busy.current = false;
      setUploading(false);
    }
  };

  const items: { id: string; label: string; icon: string; onPress: () => void }[] = [
    { id: 'photos', label: 'Photo library', icon: 'image', onPress: () => { void handle('photos'); } },
    { id: 'camera', label: 'Take photo', icon: 'camera', onPress: () => { void handle('camera'); } },
    { id: 'document', label: 'Document', icon: 'file-text', onPress: () => { void handle('document'); } },
  ];
  if (groupId && onShareListing) {
    items.push({ id: 'listing', label: 'Share listing', icon: 'grid', onPress: () => { setOpen(false); onShareListing(); } });
  }

  const unavailable = !!disabled || uploading || !userId || !matchId;
  return (
    <View style={{ flexShrink: 0 }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        disabled={unavailable}
        accessibilityRole="button"
        accessibilityLabel="Add attachment"
        accessibilityState={{ disabled: unavailable, expanded: open, busy: uploading }}
        testID="chat-attach"
        style={s.button}
      >
        {uploading ? <ActivityIndicator size="small" color={M3.ink} accessibilityLabel="Uploading attachment" /> : <Feather name="plus" size={20} color={M3.ink} />}
      </Pressable>
      <AttachmentMenu open={open} onClose={() => setOpen(false)}>
        {items.map((it) => (
          <Pressable key={it.id} onPress={it.onPress} accessibilityRole="menuitem" accessibilityLabel={it.label} testID={'chat-attach-' + it.id} style={s.item}>
            <Feather name={it.icon} size={20} color={M3.ink} />
            <Text style={s.label}>{it.label}</Text>
          </Pressable>
        ))}
      </AttachmentMenu>
    </View>
  );
}

function AttachmentMenu({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close attachments">
        <Pressable style={s.menu} onPress={() => {}} accessibilityViewIsModal role={'menu' as any} accessibilityLabel="Add attachment" testID="chat-attach-menu">
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 12, backgroundColor: M3.canvas, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  menu: { marginBottom: 76, minWidth: 220, maxWidth: '92%', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: M3.hairlineStrong, paddingVertical: 6, shadowColor: '#111111', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  item: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  label: { fontSize: 16, color: M3.ink, fontFamily: Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined },
});
