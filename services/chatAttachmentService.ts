import { attachmentSizeBytes, isHttpUrl, isUuid, rhomeListingIdFromUrl } from '../utils/sharedMedia';
import { supabase } from '../lib/supabase';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { resolveMediaUrls, pathOfRef, SIGNED_URL_TTL_SECONDS } from './signedMediaService';

const BUCKET = 'chat-attachments';
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1024;
const THUMBNAIL_SIZE = 300;

export interface ChatAttachment {
  /** Storage path inside the chat-attachments bucket (always `<uploader id>/...`). This is what new messages are rendered from. */
  path: string;
  thumbnailPath?: string;
  /** Public-style URL, kept only so builds without signed-URL support still show new messages until the bucket goes private (draft 27). */
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
}

export async function compressImage(uri: string): Promise<{ uri: string; width: number; height: number }> {
  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: MAX_IMAGE_DIMENSION } }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
  );
  return { uri: result.uri, width: result.width, height: result.height };
}

async function generateThumbnail(uri: string): Promise<string> {
  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: THUMBNAIL_SIZE } }],
    { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG }
  );
  return result.uri;
}

export async function pickImage(): Promise<ImagePicker.ImagePickerResult | null> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Photo library permission is required to send images.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: false,
    allowsMultipleSelection: true,
    selectionLimit: 5,
    quality: 0.7,
    exif: false,
  });

  if (result.canceled) return null;
  return result;
}

export async function takePhoto(): Promise<ImagePicker.ImagePickerResult | null> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Camera permission is required to take photos.');
  }

  const result = await ImagePicker.launchCameraAsync({
    quality: 0.7,
    exif: false,
  });

  if (result.canceled) return null;
  return result;
}

export async function pickDocument(): Promise<DocumentPicker.DocumentPickerResult | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
      'image/*',
    ],
    copyToCacheDirectory: true,
  });

  if (result.canceled) return null;
  return result;
}

// expo-file-system's legacy API is unavailable in browsers; read the same local URI with fetch.
async function readAttachmentBytes(uri: string): Promise<Uint8Array<ArrayBuffer>> {
  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    if (!response.ok) throw new Error('File not found');
    const incoming = new Uint8Array(await response.arrayBuffer());
    const copy = new Uint8Array(incoming.byteLength);
    copy.set(incoming);
    return copy;
  }
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
  return bytes;
}


export type ChatAttachmentErrorKind = 'unsupported' | 'file_too_large' | 'photo_too_large';
export const CHAT_ATTACHMENT_ERRORS: Record<ChatAttachmentErrorKind, string> = {
  unsupported: "This file type isn't supported. Choose a PDF, Word, Excel, text or image file.",
  file_too_large: 'This file is too large. Choose a file up to 10 MB.',
  photo_too_large: 'This photo is too large. The limit is 5 MB after compression.',
};

export class ChatAttachmentError extends Error {
  kind: ChatAttachmentErrorKind;
  constructor(kind: ChatAttachmentErrorKind) {
    super(CHAT_ATTACHMENT_ERRORS[kind]);
    this.name = 'ChatAttachmentError';
    this.kind = kind;
  }
}

const DOCUMENT_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

export function chatAttachmentKind(mimeType?: string | null): 'image' | 'file' | null {
  const mime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  if (!mime) return null;
  if (/^image\/[a-z0-9][a-z0-9.+-]*$/.test(mime)) return 'image';
  return DOCUMENT_TYPES.has(mime) ? 'file' : null;
}

export interface PreparedChatAttachment {
  uploadUri: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

export async function prepareChatAttachment(localUri: string, mimeType?: string | null, knownSize?: number | null): Promise<PreparedChatAttachment> {
  const kind = chatAttachmentKind(mimeType);
  if (!kind) throw new ChatAttachmentError('unsupported');
  const isImage = kind === 'image';
  if (!isImage && typeof knownSize === 'number' && knownSize > MAX_FILE_SIZE) throw new ChatAttachmentError('file_too_large');
  let uploadUri = localUri;
  let width: number | undefined;
  let height: number | undefined;
  if (isImage) {
    const compressed = await compressImage(localUri);
    uploadUri = compressed.uri;
    width = compressed.width;
    height = compressed.height;
  }
  const sizeBytes = Platform.OS === 'web'
    ? (await readAttachmentBytes(uploadUri)).byteLength
    : await (async () => {
        const info: any = await FileSystem.getInfoAsync(uploadUri);
        if (!info.exists) throw new Error('File not found');
        return Number(info.size) || 0;
      })();
  if (sizeBytes > (isImage ? MAX_IMAGE_SIZE : MAX_FILE_SIZE)) {
    throw new ChatAttachmentError(isImage ? 'photo_too_large' : 'file_too_large');
  }
  return { uploadUri, sizeBytes, width, height };
}

export async function removeUnusedChatAttachments(attachments: Array<Pick<ChatAttachment, 'path' | 'thumbnailPath'>>): Promise<void> {
  const paths = attachments.flatMap((a) => [a.path, a.thumbnailPath]).filter((p): p is string => !!p);
  if (!paths.length) return;
  try {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) console.warn('[chatAttachment] Could not remove unused upload:', error.message);
  } catch (e) {
    console.warn('[chatAttachment] Could not remove unused upload:', e);
  }
}

export async function uploadChatAttachment(
  userId: string,
  localUri: string,
  filename: string,
  mimeType: string,
  prepared?: PreparedChatAttachment
): Promise<ChatAttachment> {
  const kind = chatAttachmentKind(mimeType);
  if (!kind) throw new ChatAttachmentError('unsupported');
  const isImage = kind === 'image';

  const ready = prepared ?? await prepareChatAttachment(localUri, mimeType);
  const { uploadUri, sizeBytes, width, height } = ready;
  if (sizeBytes > (isImage ? MAX_IMAGE_SIZE : MAX_FILE_SIZE)) {
    throw new ChatAttachmentError(isImage ? 'photo_too_large' : 'file_too_large');
  }
  let thumbnailUrl: string | undefined;
  let thumbnailPath: string | undefined;

  const webBytes = Platform.OS === 'web' ? await readAttachmentBytes(uploadUri) : null;
  const timestamp = Date.now();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userId}/${timestamp}-${safeName}`;

  const bytes = webBytes || await readAttachmentBytes(uploadUri);

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, bytes.buffer, {
      contentType: isImage ? 'image/jpeg' : mimeType,
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage
    .from(BUCKET)
    .getPublicUrl(storagePath);

  if (isImage) {
    try {
      const thumbUri = await generateThumbnail(localUri);
      const thumbPath = `${userId}/thumbnails/${timestamp}-thumb_${safeName}`;   // first folder = uploader id (storage policy, draft 27)
      const thumbBytes = await readAttachmentBytes(thumbUri);

      const { error: thumbErr } = await supabase.storage
        .from(BUCKET)
        .upload(thumbPath, thumbBytes.buffer, { contentType: 'image/jpeg', upsert: false });
      if (thumbErr) throw thumbErr;
      const { data: thumbUrlData } = supabase.storage.from(BUCKET).getPublicUrl(thumbPath);
      thumbnailUrl = thumbUrlData.publicUrl;
      thumbnailPath = thumbPath;
    } catch (err) { console.error('[chatAttachment] Error:', err); }
  }

  return {
    path: storagePath,
    thumbnailPath,
    url: urlData.publicUrl,
    filename: safeName,
    mimeType: isImage ? 'image/jpeg' : mimeType,
    sizeBytes,
    width,
    height,
    thumbnailUrl,
  };
}

/** The message metadata for one uploaded attachment: path (what new clients render from) plus the legacy URL fields. */
export function attachmentMeta(a: ChatAttachment) {
  return {
    path: a.path, thumbnailPath: a.thumbnailPath,
    url: a.url, thumbnailUrl: a.thumbnailUrl,
    filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes,
    ...(a.width ? { width: a.width } : {}), ...(a.height ? { height: a.height } : {}),
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function getConversationMedia(matchId: string, groupId?: string | null) {
  // CTO-63 Phase B: group and inquiry threads read group_messages.
  const gid = groupId || (matchId.startsWith('group-') ? matchId.slice('group-'.length) : null);
  const { data, error } = gid
    ? await supabase
        .from('group_messages')
        .select('id, metadata, message_type, created_at, sender_id')
        .eq('group_id', gid)
        .in('message_type', ['image', 'images'])
        .order('created_at', { ascending: false })
    : await supabase
        .from('messages')
        .select('id, metadata, message_type, created_at, sender_id')
        .eq('match_id', matchId)
        .in('message_type', ['image', 'images'])
        .order('created_at', { ascending: false });

  if (error) throw error;

  const raw: { img: any; messageId: string; createdAt: string }[] = [];
  (data || []).forEach((msg: any) => {
    if (msg.metadata?.images) {
      msg.metadata.images.forEach((img: any) => raw.push({ img, messageId: msg.id, createdAt: msg.created_at }));
    } else if (msg.metadata?.path || msg.metadata?.url) {
      raw.push({ img: msg.metadata, messageId: msg.id, createdAt: msg.created_at });
    }
  });

  // Private bucket (draft 27): show signed URLs; messages from older builds carry a public URL, which resolves to the same path.
  const full = await resolveMediaUrls(BUCKET, raw.map((r) => ({ path: r.img.path, url: r.img.url })));
  const thumbs = await resolveMediaUrls(BUCKET, raw.map((r) => ({ path: r.img.thumbnailPath, url: r.img.thumbnailUrl })));
  return raw.map((r, i): { url: string; thumbnailUrl?: string; messageId: string; createdAt: string } => ({
    url: full[i], thumbnailUrl: thumbs[i] || undefined, messageId: r.messageId, createdAt: r.createdAt,
  }));
}


export interface SharedFileItem {
  url: string;
  path?: string;
  sourceUrl?: string;
  name: string;
  sizeBytes?: number;
  mimeType?: string;
  messageId: string;
  createdAt: string;
}

export interface SharedLinkItem {
  url: string;
  domain: string;
  snippet: string;
  listingId?: string;
  senderId?: string;
  senderName?: string;
  messageId: string;
  createdAt: string;
}

export interface ConversationSharedMedia {
  photos: { url: string; thumbnailUrl?: string; messageId: string; createdAt: string }[];
  files: SharedFileItem[];
  links: SharedLinkItem[];
}

const URL_RE = /(?:https?|rhome):\/\/[^\s<>"'()]+/gi;

export async function getConversationSharedMedia(
  matchId: string,
  groupId?: string | null,
): Promise<ConversationSharedMedia> {
  const gid = groupId || (matchId.startsWith('group-') ? matchId.slice('group-'.length) : null);
  const { data, error } = gid
    ? await supabase
        .from('group_messages')
        .select('id, content, metadata, message_type, created_at, sender_id')
        .eq('group_id', gid)
        .order('created_at', { ascending: false })
        .limit(200)
    : await supabase
        .from('messages')
        .select('id, content, metadata, message_type, created_at, sender_id')
        .eq('match_id', matchId)
        .order('created_at', { ascending: false })
        .limit(200);

  if (error) throw error;

  const rawPhotos: { img: any; messageId: string; createdAt: string }[] = [];
  const rawFiles: { file: any; messageId: string; createdAt: string }[] = [];
  const links: SharedLinkItem[] = [];
  const seenUrls = new Set<string>();

  const sorted = [...(data || [])].sort((a: any, b: any) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  sorted.forEach((msg: any) => {
    const type = String(msg.message_type || '').toLowerCase();
    const meta = msg.metadata || {};

    if (type === 'image' || type === 'images') {
      if (Array.isArray(meta.images)) {
        meta.images.forEach((img: any) => rawPhotos.push({ img, messageId: msg.id, createdAt: msg.created_at }));
      } else if (meta.path || meta.url) {
        rawPhotos.push({ img: meta, messageId: msg.id, createdAt: msg.created_at });
      }
    } else if (type === 'file' || type === 'document' || meta.fileUrl || meta.fileName || meta.file_url) {
      rawFiles.push({ file: meta, messageId: msg.id, createdAt: msg.created_at });
    }

    const text = typeof msg.content === 'string' ? msg.content : '';
    const senderId = msg.sender_id ? String(msg.sender_id) : undefined;
    if (meta.kind === 'listing_share' && isUuid(meta.listing_id)) {
      const listingId = String(meta.listing_id).toLowerCase();
      const key = 'listing:' + listingId;
      if (!seenUrls.has(key)) {
        seenUrls.add(key);
        links.push({ url: 'https://rhomeapp.io/l/' + listingId, domain: 'rhomeapp.io', snippet: text, listingId, senderId, messageId: msg.id, createdAt: msg.created_at });
      }
    }
    const matches = text.match(URL_RE);
    if (matches) {
      for (const rawUrl of matches) {
        const cleaned = rawUrl.replace(/[.,!?;:]+$/, '');
        const listingId = rhomeListingIdFromUrl(cleaned);
        if (!listingId && !isHttpUrl(cleaned)) continue;
        const key = listingId ? 'listing:' + listingId : cleaned;
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        let domain = cleaned;
        try {
          domain = listingId ? 'rhomeapp.io' : new URL(cleaned).hostname.replace(/^www\./, '');
        } catch {
          /* keep raw */
        }
        links.push({
          url: cleaned,
          domain,
          snippet: text.length > 96 ? text.slice(0, 96) + '…' : text,
          ...(listingId ? { listingId } : {}),
          senderId,
          messageId: msg.id,
          createdAt: msg.created_at,
        });
      }
    }
  });

  const senderIds = [...new Set(links.map((l) => l.senderId).filter((id): id is string => !!id))];
  const sendersPromise = (async () => {
    if (!senderIds.length) return;
    try {
      const { data: senders } = await supabase.from('users').select('id, display_name, first_name').in('id', senderIds);
      const names = new Map<string, string>();
      for (const u of (senders || []) as any[]) {
        const name = String(u.display_name || u.first_name || '').trim();
        if (name) names.set(String(u.id), name);
      }
      for (const l of links) {
        if (l.senderId && names.has(l.senderId)) l.senderName = names.get(l.senderId);
      }
    } catch { /* Sender name is optional; existing messages do not require a migration. */ }
  })();

  const [fullPhotos, thumbPhotos, fileUrls] = await Promise.all([
    resolveMediaUrls(BUCKET, rawPhotos.map((r) => ({ path: r.img.path, url: r.img.url }))),
    resolveMediaUrls(BUCKET, rawPhotos.map((r) => ({ path: r.img.thumbnailPath, url: r.img.thumbnailUrl }))),
    resolveMediaUrls(BUCKET, rawFiles.map((r) => ({ path: r.file.path, url: r.file.url || r.file.fileUrl || r.file.file_url }))),
  ]);

  const photos = rawPhotos
    .map((r, i) => ({
      url: fullPhotos[i],
      thumbnailUrl: thumbPhotos[i] || undefined,
      messageId: r.messageId,
      createdAt: r.createdAt,
    }))
    .filter((p) => !!p.url);

  const files: SharedFileItem[] = rawFiles
    .map((r, i) => ({
      url: fileUrls[i] || r.file.url || r.file.fileUrl || r.file.file_url || '',
      path: r.file.path || undefined,
      sourceUrl: r.file.url || r.file.fileUrl || r.file.file_url || undefined,
      name: String(r.file.name || r.file.fileName || r.file.filename || 'Shared file'),
      sizeBytes: attachmentSizeBytes(r.file),
      mimeType: r.file.mimeType || r.file.mime_type || undefined,
      messageId: r.messageId,
      createdAt: r.createdAt,
    }))
    .filter((f) => !!f.url || !!f.name);

  await sendersPromise;
  return { photos, files, links };
}

/** Resolve a fresh URL when the user opens a shared file. */
export async function resolveSharedFileUrl(file: SharedFileItem): Promise<string> {
  const original = file.sourceUrl || file.url;
  const path = pathOfRef(BUCKET, { path: file.path, url: original });
  let url: string | null | undefined = original;
  if (path) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error) throw error;
    url = data?.signedUrl;
  }
  if (!isHttpUrl(url)) throw new Error("Couldn't open this file. Try again.");
  return url as string;
}
