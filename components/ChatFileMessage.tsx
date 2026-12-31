/**
 * File attachment card inside a chat thread (Batch 4 Spec — R22 / 03-thread-390.png).
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet, Linking, Platform } from 'react-native';
import { Feather } from './VectorIcons';
import { createErrorHandler } from '../utils/errorLogger';
import { pathOfRef, resolveMediaUrls } from '../services/signedMediaService';

interface ChatFileMessageProps {
  url?: string;
  /** Storage path in the private chat-attachments bucket; the link is signed when the file is opened (so it never expires on screen). */
  path?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  isMine: boolean;
  timestamp: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function shortTypeLabel(mimeType: string, filename: string): string {
  const m = (mimeType || '').toLowerCase();
  if (m.includes('pdf') || filename.toLowerCase().endsWith('.pdf')) return 'PDF';
  if (m.includes('word') || m.includes('document')) return 'DOC';
  if (m.includes('image')) return 'IMG';
  const ext = filename.split('.').pop();
  return ext && ext.length <= 5 ? ext.toUpperCase() : 'FILE';
}

function getFileIcon(mimeType: string): string {
  if ((mimeType || '').includes('pdf')) return 'file-text';
  if ((mimeType || '').includes('word') || (mimeType || '').includes('document')) return 'file-text';
  if ((mimeType || '').includes('image')) return 'image';
  return 'file';
}

const ChatFileMessage: React.FC<ChatFileMessageProps> = ({
  url, path, filename, mimeType, sizeBytes, isMine,
}) => {
  const handleOpen = async () => {
    const [target] = pathOfRef('chat-attachments', { path, url })
      ? await resolveMediaUrls('chat-attachments', [{ path, url }])
      : [url || ''];
    if (!target) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(target).catch(createErrorHandler('ChatFileMessage', 'openURL'));
    }
  };

  return (
    <View style={[styles.container, isMine ? styles.mine : styles.theirs]} testID="chat-file-card">
      <View style={styles.iconBox}>
        <Feather name={getFileIcon(mimeType) as any} size={20} color="#111111" />
      </View>
      <View style={styles.info}>
        <Text style={styles.filename} numberOfLines={1}>{filename}</Text>
        <Text style={styles.meta}>
          {formatFileSize(sizeBytes)} · {shortTypeLabel(mimeType, filename)}
        </Text>
      </View>
      <Pressable
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${filename}`}
        style={styles.openBtn}
      >
        <Text style={styles.openText}>Open</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    minWidth: 220,
    maxWidth: 320,
  },
  mine: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(17,17,17,0.08)',
  },
  theirs: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(17,17,17,0.08)',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F2F3F5',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  filename: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  meta: {
    fontSize: 14,
    color: '#4A4F55',
  },
  openBtn: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  openText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62F28',
  },
});

export default ChatFileMessage;
