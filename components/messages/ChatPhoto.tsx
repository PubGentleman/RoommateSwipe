import React, { useEffect, useState } from 'react';
import { View, Image, Pressable, Modal } from 'react-native';
import { resolveMediaUrls } from '../../services/signedMediaService';

type Img = { url?: string; thumbnailUrl?: string; path?: string; thumbnailPath?: string };

export function imagesOfMessage(m: { message_type?: string; metadata?: any }): Img[] {
  const meta = m?.metadata || {};
  if (m?.message_type === 'images' && Array.isArray(meta.images)) return meta.images;
  if (m?.message_type === 'image' && (meta.path || meta.url)) return [meta];
  return [];
}

/** CTO-63 Phase B: phone photos render as photos on web instead of the "Sent a photo" text. */
export function ChatPhoto({ images, label }: { images: Img[]; label: string }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([
      resolveMediaUrls('chat-attachments', images.map((i) => ({ path: i.thumbnailPath || i.path, url: i.thumbnailUrl || i.url }))),
      resolveMediaUrls('chat-attachments', images.map((i) => ({ path: i.path, url: i.url }))),
    ]).then(([thumbs, full]) => {
      if (alive) setUrls(full.map((u, i) => u || thumbs[i] || ''));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [images.map((i) => i.path || i.url).join('|')]);
  return (
    <View style={{ gap: 4 }} testID="chat-photo">
      {images.map((_, i) => (
        <Pressable key={i} onPress={() => setOpen(i)} accessibilityRole="imagebutton" accessibilityLabel={label}>
          {urls[i] ? (
            <Image source={{ uri: urls[i] }} style={{ width: 220, height: 220, borderRadius: 14, backgroundColor: '#E6E8EC' }} resizeMode="cover" />
          ) : (
            <View style={{ width: 220, height: 220, borderRadius: 14, backgroundColor: '#E6E8EC' }} />
          )}
        </Pressable>
      ))}
      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(17,17,17,0.92)', alignItems: 'center', justifyContent: 'center' }} onPress={() => setOpen(null)} accessibilityRole="button" accessibilityLabel="Close photo">
          {open !== null && urls[open] ? <Image source={{ uri: urls[open] }} style={{ width: '92%', height: '86%' }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </View>
  );
}
