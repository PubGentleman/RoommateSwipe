import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Animated, Easing, Image, Linking, Modal, PanResponder, Platform, Pressable, ScrollView,
  StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../VectorIcons';
import {
  pickImage, takePhoto, pickDocument, uploadChatAttachment, attachmentMeta, formatFileSize,
  prepareChatAttachment, removeUnusedChatAttachments, chatAttachmentKind,
  ChatAttachmentError, CHAT_ATTACHMENT_ERRORS,
  type ChatAttachment, type PreparedChatAttachment,
} from '../../services/chatAttachmentService';
import { sendStructuredMessage } from '../../services/messageService';
import { sendGroupMessage } from '../../services/groupService';

type Kind = 'photos' | 'camera' | 'document';
type Phase = 'uploading' | 'sending' | 'failed' | 'too_large' | 'unsupported' | 'permission';

type Asset = { uri: string; name: string; mime: string; size?: number | null };

interface Job {
  id: number;
  key: string;
  userId: string;
  threadId: string;
  groupId: string | null;
  kind: Kind;
  assets: Asset[];
  prepared: (PreparedChatAttachment | undefined)[];
  uploaded: (ChatAttachment | undefined)[];
  phase: Phase;
  canceled: boolean;
  running: boolean;
  error?: string;
  errorName?: string;
  errorImage?: boolean;
  permissionKind?: Kind;
  deliver: (saved: any | null) => void;
}

type Listener = () => void;
const listeners = new Set<Listener>();
const stores = new Map<string, Job[]>();
const EMPTY: Job[] = [];
let sequence = 0;

const subscribe = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };
const emit = () => { for (const l of listeners) l(); };
function put(key: string, jobs: Job[]) {
  if (jobs.length) stores.set(key, jobs); else stores.delete(key);
  emit();
}
function update(job: Job, patch: Partial<Job> = {}) {
  Object.assign(job, patch);
  const jobs = stores.get(job.key) || EMPTY;
  if (jobs.includes(job)) { stores.set(job.key, [...jobs]); emit(); }
}
function drop(job: Job) {
  put(job.key, (stores.get(job.key) || EMPTY).filter((j) => j !== job));
}
function useJobs(key: string | null): Job[] {
  return useSyncExternalStore(subscribe, () => (key ? stores.get(key) || EMPTY : EMPTY), () => EMPTY);
}
export function chatAttachmentKey(userId?: string | null, matchId?: string | null, groupId?: string | null): string | null {
  if (!userId || (!matchId && !groupId)) return null;
  return userId + ':' + (groupId ? 'group-' + groupId : String(matchId));
}
const isBusy = (key: string) => (stores.get(key) || EMPTY).some((j) => j.running || j.phase === 'uploading' || j.phase === 'sending');

export async function runAttachmentJob(job: Job): Promise<void> {
  if (job.running || job.canceled) return;
  job.running = true;
  update(job, { phase: 'uploading', error: undefined, errorName: undefined });
  let current = -1;
  try {
    // Validate the whole selection before uploading any of it.
    for (let i = 0; i < job.assets.length; i++) {
      current = i;
      if (!chatAttachmentKind(job.assets[i].mime)) throw new ChatAttachmentError('unsupported');
    }
    for (let i = 0; i < job.assets.length; i++) {
      current = i;
      if (!job.prepared[i] && !job.uploaded[i]) {
        const a = job.assets[i];
        job.prepared[i] = await prepareChatAttachment(a.uri, a.mime, a.size);
        update(job);
      }
      if (job.canceled) return;
    }
    for (let i = 0; i < job.assets.length; i++) {
      current = i;
      if (job.canceled) return;
      if (job.uploaded[i]) continue;
      const a = job.assets[i];
      const uploaded = await uploadChatAttachment(job.userId, a.uri, a.name, a.mime, job.prepared[i]);
      job.uploaded[i] = uploaded;
      if (job.canceled) {
        await removeUnusedChatAttachments([uploaded]);
        job.uploaded[i] = undefined;
        return;
      }
      update(job);
    }
    if (job.canceled) return;
    current = -1;
    const files = job.uploaded as ChatAttachment[];
    let type: 'image' | 'images' | 'file';
    let metadata: Record<string, any>;
    let content: string;
    if (job.kind === 'document') {
      type = 'file';
      metadata = attachmentMeta(files[0]);
      content = 'Sent a file: ' + files[0].filename;
    } else if (files.length === 1) {
      type = 'image';
      metadata = attachmentMeta(files[0]);
      content = 'Sent a photo';
    } else {
      type = 'images';
      metadata = { images: files.map(attachmentMeta) };
      content = 'Sent ' + files.length + ' photos';
    }
    update(job, { phase: 'sending' });
    let saved: any = null;
    if (job.groupId) {
      const g = await sendGroupMessage(job.userId, job.groupId, content, type, metadata);
      if (g) saved = { id: g.id, match_id: job.threadId, sender_id: g.senderId, content: g.content, created_at: g.createdAt, message_type: g.messageType || type, metadata: g.metadata || metadata };
    } else {
      saved = await sendStructuredMessage(job.userId, job.threadId, type, metadata, content);
    }
    job.running = false;
    try { job.deliver(saved); } finally { drop(job); }
  } catch (e: any) {
    job.running = false;
    if (job.canceled) return;
    if (e instanceof ChatAttachmentError) {
      const asset = current >= 0 ? job.assets[current] : job.assets[0];
      update(job, {
        phase: e.kind === 'unsupported' ? 'unsupported' : 'too_large',
        error: CHAT_ATTACHMENT_ERRORS[e.kind],
        errorName: asset?.name,
        errorImage: e.kind === 'photo_too_large',
      });
    } else {
      update(job, { phase: 'failed', error: "Couldn't upload. Try again." });
    }
  } finally {
    job.running = false;
    emit();
  }
}

function cancelJob(job: Job) {
  if (job.phase === 'sending') return;
  job.canceled = true;
  drop(job);
  const unused = job.uploaded.filter((a): a is ChatAttachment => !!a);
  for (let i = 0; i < job.uploaded.length; i++) job.uploaded[i] = undefined;
  if (unused.length) void removeUnusedChatAttachments(unused);
}

export interface WebChatAttachmentButtonProps {
  userId?: string;
  matchId?: string | null;
  groupId?: string | null;
  disabled?: boolean;
  onSent: (message: any, threadId: string) => void;
  onReloadGroup?: (groupId: string, threadId: string) => void;
  onError?: (message: string) => void;
  onShareListing?: () => void;
}

const pickers = new Map<number, (kind: Kind, replace?: Job) => void>();

/** Shared composer + button for mobile web, desktop web, iOS and Android. */
export function WebChatAttachmentButton(props: WebChatAttachmentButtonProps) {
  const { userId, matchId, groupId, disabled, onShareListing } = props;
  const key = chatAttachmentKey(userId, matchId, groupId);
  const jobs = useJobs(key);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);
  const buttonRef = useRef<any>(null);
  const pickerToken = useRef<number>(0);
  if (!pickerToken.current) pickerToken.current = ++sequence;
  const picking = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const { width, height } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 1024;
  const uploading = jobs.some((j) => j.phase === 'uploading' || j.phase === 'sending');

  const focusButton = () => {
    setTimeout(() => { try { buttonRef.current?.focus?.(); } catch { /* ignore */ } }, 0);
  };
  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) focusButton();
  };

  const handle = async (kind: Kind, replace?: Job) => {
    const p = latest.current;
    setOpen(false);
    const k = chatAttachmentKey(p.userId, p.matchId, p.groupId);
    if (!p.userId || !k || p.disabled || picking.current || isBusy(k)) return;
    if (kind === 'camera' && Platform.OS === 'web') return;
    picking.current = true;
    const threadId = p.matchId || (p.groupId ? 'group-' + p.groupId : '');
    const gid = p.groupId || null;
    const job: Job = {
      id: ++sequence, key: k, userId: p.userId, threadId, groupId: gid, kind,
      assets: [], prepared: [], uploaded: [], phase: 'uploading', canceled: false, running: false,
      deliver: (saved) => {
        const now = latest.current;
        if (chatAttachmentKey(now.userId, now.matchId, now.groupId) !== k) {
          // The message is saved; update only the conversation list through a callback that checks the thread.
          return;
        }
        if (saved) now.onSent(saved, threadId);
        else if (gid) now.onReloadGroup?.(gid, threadId);
      },
    };
    try {
      // Start the picker directly from the click so the browser keeps the user gesture.
      const picked = kind === 'photos' ? pickImage() : kind === 'camera' ? takePhoto() : pickDocument();
      const result: any = await picked;
      if (!result || result.canceled || !result.assets || result.assets.length === 0) return;
      const selected: any[] = kind === 'photos' ? result.assets.slice(0, 5) : result.assets.slice(0, 1);
      job.assets = selected.map((a, i) => ({
        uri: a.uri,
        name: kind === 'document' ? (a.name || a.file?.name || 'file-' + Date.now()) : (a.fileName || a.file?.name || 'photo-' + Date.now() + '-' + i + '.jpg'),
        mime: String(a.mimeType || a.file?.type || ''),
        size: typeof a.size === 'number' ? a.size : typeof a.fileSize === 'number' ? a.fileSize : typeof a.file?.size === 'number' ? a.file.size : null,
      }));
      const existing = (stores.get(k) || EMPTY).filter((j) => j !== replace);
      put(k, [...existing, job]);
      picking.current = false;
      await runAttachmentJob(job);
    } catch (e: any) {
      const message = String(e?.message || '');
      if (/permission/i.test(message)) {
        job.phase = 'permission';
        job.permissionKind = kind;
        job.error = message;
        put(k, [...(stores.get(k) || EMPTY).filter((j) => j !== replace && j !== job), job]);
      } else if (replace) {
        put(k, (stores.get(k) || EMPTY).includes(replace) ? stores.get(k)! : [...(stores.get(k) || EMPTY), replace]);
      } else {
        job.phase = 'permission';
        job.permissionKind = kind;
        job.error = message || (kind === 'document' ? 'Could not open the file picker.' : kind === 'camera' ? 'Could not take the photo.' : 'Could not open the photo library.');
        job.permissionKind = kind;
        put(k, [...(stores.get(k) || EMPTY), job]);
      }
    } finally {
      picking.current = false;
    }
  };

  const handleRef = useRef(handle);
  handleRef.current = handle;
  useEffect(() => {
    const token = pickerToken.current;
    pickerHandlers.set(token, (kind, replace) => { void handleRef.current(kind, replace); });
    return () => { pickerHandlers.delete(token); };
  }, []);
  useEffect(() => {
    if (key) {
      keyHandlers.set(key, pickerToken.current);
      return () => { if (keyHandlers.get(key) === pickerToken.current) keyHandlers.delete(key); };
    }
  }, [key]);

  useEffect(() => { setOpen(false); }, [key, disabled]);

  const show = () => {
    if (open) { close(); return; }
    if (desktop) {
      const node = buttonRef.current;
      const dom = node?.getBoundingClientRect ? node : null;
      if (dom) {
        const r = dom.getBoundingClientRect();
        const composer = dom.closest?.('[data-testid="chat-composer"]');
        const top = composer ? composer.getBoundingClientRect().top : r.top;
        setAnchor({ left: Math.max(8, Math.min(r.left, width - 296)), bottom: Math.max(8, height - top + 8) });
      } else if (node?.measureInWindow) {
        node.measureInWindow((x: number, y: number) => setAnchor({ left: Math.max(8, Math.min(x, width - 296)), bottom: Math.max(8, height - y + 18) }));
      }
    }
    setOpen(true);
  };

  const items: { id: string; label: string; icon: string; onPress: () => void }[] = [
    { id: 'photos', label: 'Photo library', icon: 'image', onPress: () => { void handle('photos'); } },
  ];
  if (Platform.OS !== 'web') items.push({ id: 'camera', label: 'Camera', icon: 'camera', onPress: () => { void handle('camera'); } });
  items.push({ id: 'document', label: 'File', icon: 'file-text', onPress: () => { void handle('document'); } });
  if (groupId && onShareListing) {
    items.push({ id: 'listing', label: 'Share a listing', icon: 'home', onPress: () => { close(); onShareListing(); } });
  }

  const unavailable = !!disabled || uploading || !userId || !key;
  return (
    <View style={{ flexShrink: 0 }}>
      <Pressable
        ref={buttonRef}
        onPress={show}
        disabled={unavailable}
        accessibilityRole="button"
        accessibilityLabel="Add attachment"
        accessibilityState={{ disabled: unavailable, expanded: open, busy: uploading }}
        testID="chat-attach"
        style={[s.button, unavailable ? { opacity: 0.5 } : null]}
      >
        <Feather name="plus" size={20} color="#111111" />
      </Pressable>
      {open ? <AttachmentMenu desktop={desktop} anchor={anchor} onClose={() => close()} items={items} /> : null}
    </View>
  );
}

const pickerHandlers = pickers;
const keyHandlers = new Map<string, number>();

function AttachmentMenu({ desktop, anchor, onClose, items }: {
  desktop: boolean;
  anchor: { left: number; bottom: number } | null;
  onClose: () => void;
  items: { id: string; label: string; icon: string; onPress: () => void }[];
}) {
  const insets = useSafeAreaInsets();
  const refs = useRef<any[]>([]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const translate = useRef(new Animated.Value(0)).current;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_e, g) => { if (g.dy > 0) translate.setValue(g.dy); },
    onPanResponderRelease: (_e, g) => {
      if (g.dy > 70 || g.vy > 0.8) closeRef.current();
      else Animated.spring(translate, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
    },
    onPanResponderTerminate: () => translate.setValue(0),
  })).current;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const timer = setTimeout(() => refs.current[0]?.focus?.(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); return; }
      const active = document.activeElement;
      const index = refs.current.findIndex((r) => r && (r === active || r.contains?.(active)));
      let next = -1;
      if (e.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
      else if (e.key === 'ArrowUp') next = index <= 0 ? items.length - 1 : index - 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = items.length - 1;
      if (next >= 0) { e.preventDefault(); refs.current[next]?.focus?.(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { clearTimeout(timer); document.removeEventListener('keydown', onKey, true); };
  }, [items.length]);

  const options = items.map((it, i) => (
    <Pressable key={it.id} ref={(n: any) => { refs.current[i] = n; }} onPress={it.onPress}
      accessibilityRole="menuitem" accessibilityLabel={it.label} testID={'chat-attach-' + it.id}
      style={[s.item, i === items.length - 1 ? { borderBottomWidth: 0 } : null]}>
      <View style={s.iconTile}><Feather name={it.icon} size={18} color="#111111" /></View>
      <Text style={s.label}>{it.label}</Text>
    </Pressable>
  ));
  const limits = 'Up to 5 photos, 5 MB each after compression. Files up to 10 MB: PDF, Word, Excel, text or images.';

  return (
    <Modal visible transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={() => onClose()}>
      <View style={[StyleSheet.absoluteFill, desktop ? null : s.scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close attachments" accessibilityRole="button" />
        {desktop ? (
          <View accessibilityViewIsModal role={'menu' as any} accessibilityLabel="Add attachment" testID="chat-attach-menu"
            style={[s.popover, anchor ? { left: anchor.left, bottom: anchor.bottom } : { left: 16, bottom: 82 }]}>
            {options}
            <Text style={[s.sub, s.popLimits]}>{limits}</Text>
          </View>
        ) : (
          <Animated.View accessibilityViewIsModal accessibilityLabel="Add attachment" testID="chat-attach-menu"
            style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12), transform: [{ translateY: translate }] }]}
            {...pan.panHandlers}>
            <View style={s.handle} />
            <View style={s.sheetHeader}>
              <Text style={s.sheetTitle} accessibilityRole="header">Add attachment</Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="chat-attach-close" style={s.iconButton}>
                <Feather name="x" size={22} color="#111111" />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ gap: 8 }}>
              <View accessibilityRole={'menu' as any} accessibilityLabel="Add attachment">{options}</View>
              <Text style={s.sub}>{limits}</Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel" testID="chat-attach-cancel" style={s.action}>
                <Text style={s.actionText}>Cancel</Text>
              </Pressable>
            </ScrollView>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

function ProgressBar({ value }: { value: number | null }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (value != null) return;
    const loop = Animated.loop(Animated.timing(anim, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [anim, value]);
  return (
    <View style={s.bar} accessibilityRole="progressbar" accessibilityLabel="Upload progress"
      accessibilityValue={value != null ? { min: 0, max: 100, now: Math.round(value * 100) } : undefined}>
      {value != null ? (
        <View style={[s.barFill, { width: (Math.round(value * 100) + '%') as any }]} />
      ) : (
        <Animated.View style={[s.barFill, { width: '35%', left: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '65%'] }) }]} />
      )}
    </View>
  );
}

function UploadBubble({ job, disabled }: { job: Job; disabled?: boolean }) {
  const first = job.assets[0];
  const photo = job.kind !== 'document';
  const name = job.errorName || first?.name || (job.kind === 'camera' ? 'Camera' : job.kind === 'photos' ? 'Photo library' : 'File');
  const sizes = job.prepared.map((p, i) => job.uploaded[i]?.sizeBytes ?? p?.sizeBytes);
  const totalSize = sizes.length && sizes.every((n) => typeof n === 'number') ? sizes.reduce<number>((sum, n) => sum + (n || 0), 0) : null;
  const sent = job.uploaded.filter(Boolean).length;
  const multi = job.assets.length > 1;
  const working = job.phase === 'uploading' || job.phase === 'sending';
  const chooseAnother = () => {
    const token = keyHandlers.get(job.key);
    const fn = token != null ? pickerHandlers.get(token) : undefined;
    fn?.(job.kind, job);
  };
  const status = job.phase === 'sending' ? 'Sending'
    : multi ? 'Sending ' + Math.min(sent + 1, job.assets.length) + ' of ' + job.assets.length + ' photos'
    : 'Uploading';
  const fileIcon = job.assets.length && (photo || chatAttachmentKind(first?.mime) === 'image') ? 'image'
    : first?.mime?.includes('excel') || first?.mime?.includes('spreadsheet') ? 'grid' : 'file-text';

  return (
    <View style={s.upload} testID="chat-upload-bubble" accessibilityLiveRegion={working ? 'polite' : 'assertive'}>
      <View style={s.row}>
        {photo && first?.uri ? (
          <Image source={{ uri: first.uri }} style={s.thumb} resizeMode="cover" accessibilityLabel={name} />
        ) : (
          <View style={s.fileTile}><Feather name={fileIcon} size={20} color="#111111" /></View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.filename} numberOfLines={1} ellipsizeMode="middle" accessibilityLabel={name} {...(Platform.OS === 'web' ? ({ title: name } as any) : {})}>{name}</Text>
          {working ? <Text style={s.sub}>{[status, totalSize != null ? formatFileSize(totalSize) : null].filter(Boolean).join(' · ')}</Text> : null}
        </View>
        {job.phase === 'uploading' ? (
          <Pressable onPress={() => cancelJob(job)} accessibilityRole="button" accessibilityLabel={'Cancel upload of ' + name} testID="chat-upload-cancel" style={[s.iconButton, s.cancel]}>
            <Text style={s.cancelText}>{'Cancel ×'}</Text>
          </Pressable>
        ) : null}
      </View>
      {working ? <ProgressBar value={multi ? sent / job.assets.length : null} /> : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }} accessibilityRole="alert">
            <Feather name="alert-circle" size={18} color="#C62F28" />
            <Text style={s.error}>{job.error}</Text>
          </View>
          <View style={s.actions}>
            {job.phase === 'failed' ? (
              <Pressable disabled={disabled} accessibilityRole="button" testID="chat-upload-retry"
                onPress={() => { if (!job.running && !isBusy(job.key)) void runAttachmentJob(job); }}
                style={[s.action, s.primary, disabled ? { opacity: 0.5 } : null]}>
                <Text style={s.actionText}>Retry</Text>
              </Pressable>
            ) : null}
            {job.phase === 'too_large' || job.phase === 'unsupported' ? (
              <Pressable disabled={disabled} accessibilityRole="button" testID="chat-upload-choose" onPress={chooseAnother}
                style={[s.action, s.primary, disabled ? { opacity: 0.5 } : null]}>
                <Text style={s.actionText}>{job.errorImage ? 'Choose another photo' : 'Choose another file'}</Text>
              </Pressable>
            ) : null}
            {job.phase === 'permission' && Platform.OS !== 'web' && /permission/i.test(job.error || '') ? (
              <Pressable accessibilityRole="button" testID="chat-upload-settings" onPress={() => { void Linking.openSettings(); }} style={[s.action, s.primary]}>
                <Text style={s.actionText}>Open Settings</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" testID="chat-upload-remove" onPress={() => drop(job)} style={s.action}>
              <Text style={s.actionText}>Remove</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

/** Pending uploads at the end of the conversation. */
export function ChatUploadBubbles({ userId, matchId, groupId, disabled }: {
  userId?: string | null; matchId?: string | null; groupId?: string | null; disabled?: boolean;
}) {
  const jobs = useJobs(chatAttachmentKey(userId, matchId, groupId));
  if (!jobs.length) return null;
  return (
    <View style={{ gap: 10, width: '100%', alignItems: 'flex-end', marginVertical: 8 }} testID="chat-upload-bubbles">
      {jobs.map((job) => <UploadBubble key={job.id} job={job} disabled={disabled} />)}
    </View>
  );
}

export const SharedChatAttachmentButton = WebChatAttachmentButton;

const FONT = Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : undefined;
const s = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  scrim: { backgroundColor: 'rgba(17,17,17,0.48)', justifyContent: 'flex-end' },
  sheet: { width: '100%', maxHeight: '90%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingHorizontal: 16, gap: 8 },
  handle: { width: 40, height: 4, borderRadius: 4, backgroundColor: '#D1D5DB', alignSelf: 'center', marginBottom: 6 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '700', color: '#111111', fontFamily: Platform.OS === 'web' ? '"Plus Jakarta Sans", Inter, sans-serif' : undefined },
  popover: { position: 'absolute', width: 288, maxWidth: '100%', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', borderRadius: 16, padding: 8, shadowColor: '#000000', shadowOpacity: 0.16, shadowRadius: 30, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  item: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.08)', backgroundColor: '#FFFFFF' },
  iconTile: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, fontSize: 16, fontWeight: '500', color: '#111111', fontFamily: FONT },
  sub: { fontSize: 14, lineHeight: 20, color: '#4B5563', fontFamily: FONT },
  popLimits: { paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)', marginTop: 4 },
  upload: { alignSelf: 'flex-end', width: '100%', maxWidth: 360, backgroundColor: '#FFF1EF', borderWidth: 1, borderColor: '#F5D5D0', borderRadius: 16, padding: 12, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  thumb: { width: 48, height: 48, borderRadius: 10, flexShrink: 0 },
  fileTile: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  filename: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111111', fontFamily: FONT },
  bar: { height: 4, backgroundColor: '#FFFFFF', borderRadius: 99, overflow: 'hidden', marginTop: 4 },
  barFill: { position: 'absolute', top: 0, bottom: 0, left: 0, height: 4, backgroundColor: '#FF5A4A', borderRadius: 99 },
  // The written spec calls the action "Cancel ×"; give the text room while keeping a 44px target.
  cancel: { width: 'auto' as any, minWidth: 44, paddingHorizontal: 4 },
  cancelText: { fontSize: 14, fontWeight: '600', color: '#111111', fontFamily: FONT },
  error: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontWeight: '500', color: '#C62F28', fontFamily: FONT },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.2)', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' },
  actionText: { fontSize: 14, fontWeight: '600', color: '#111111', fontFamily: FONT, textAlign: 'center' },
});
