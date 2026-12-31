import React, { useContext, useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../VectorIcons';
import { ListingPhoto } from '../ListingPhoto';
import { AuthContext } from '../../contexts/AuthContext';
import { fetchSharedListings } from '../../services/groupListingShareService';
import { priceLabel, placeLabel, type SharedListing } from '../../utils/groupListingShare';
import { isHttpUrl, sharedMediaDate } from '../../utils/sharedMedia';
import { fetchLinkPreview } from '../../utils/linkPreview';
import { openListing } from '../groupShare/GroupListingMessageCard';
import { resolveSharedFileUrl, type SharedFileItem, type SharedLinkItem } from '../../services/chatAttachmentService';

const FONT = Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : undefined;

export function MiddleFileName({ name }: { name: string }) {
  const [width, setWidth] = useState(0);
  let shown = name;
  if (Platform.OS === 'web' && width > 0 && typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = '600 14px Inter, system-ui, sans-serif';
        const available = width - 2;
        if (ctx.measureText(name).width > available) {
          const dot = name.lastIndexOf('.');
          const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : '';
          const base = ext ? name.slice(0, -ext.length) : name;
          let lo = 0;
          let hi = base.length;
          const make = (n: number) => {
            const tail = Math.min(4, Math.floor(n / 3));
            return base.slice(0, n - tail) + '…' + (tail ? base.slice(-tail) : '') + ext;
          };
          while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (ctx.measureText(make(mid)).width <= available) lo = mid; else hi = mid - 1;
          }
          shown = make(lo);
        }
      }
    } catch { /* use the default truncation */ }
  }
  return (
    <View style={{ width: '100%', minWidth: 0 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      {...(Platform.OS === 'web' ? ({ title: name } as any) : {})}>
      <Text style={s.name} numberOfLines={1} ellipsizeMode="middle" accessibilityLabel={name}
        {...(Platform.OS === 'web' ? ({ title: name } as any) : {})}>{shown}</Text>
    </View>
  );
}

export function SharedMiniListingCard({ listingId, meta }: { listingId: string; meta?: string }) {
  const navigation = useNavigation<any>();
  const viewerId = useContext(AuthContext)?.user?.id ?? null;
  const { width } = useWindowDimensions();
  const [listing, setListing] = useState<SharedListing | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    let alive = true;
    setState('loading');
    setListing(null);
    fetchSharedListings([listingId], viewerId).then((rows) => {
      if (!alive) return;
      const l = rows[listingId.toLowerCase()];
      if (l && l.availability === 'available') { setListing(l); setState('ready'); }
      else setState('unavailable');
    }).catch(() => { if (alive) setState('unavailable'); });
    return () => { alive = false; };
  }, [listingId, viewerId]);

  if (state === 'loading') return <View style={[s.mini, { minHeight: 94, backgroundColor: '#F2F3F5' }]} testID="shared-mini-listing-loading" />;
  if (state !== 'ready' || !listing) {
    return <View style={s.mini} testID="shared-mini-listing-unavailable"><Text style={s.sub}>Listing unavailable</Text></View>;
  }
  return (
    <Pressable onPress={() => openListing(navigation, listing.id)} accessibilityRole="link"
      accessibilityLabel={'View listing: ' + listing.title} style={s.mini} testID="shared-mini-listing">
      <ListingPhoto uri={listing.photo} style={{ width: width <= 359 ? 60 : 72, height: 72, borderRadius: 10, flexShrink: 0 }}
        iconSize={22} accessibilityLabel={listing.title} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={s.name}>{listing.title}</Text>
        <Text style={s.sub}>{[priceLabel(listing.rent), placeLabel(listing)].filter(Boolean).join(' · ')}</Text>
        {meta ? <Text style={s.sub}>{meta}</Text> : null}
        <Text style={s.link}>View listing →</Text>
      </View>
    </Pressable>
  );
}

const previewCache = new Map<string, Promise<{ title?: string; description?: string; image?: string; siteName?: string } | null>>();

export function SharedExternalLinkRow({ link, meta, first }: { link: SharedLinkItem; meta: string; first: boolean }) {
  const [preview, setPreview] = useState<{ title?: string; image?: string } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    setPreview(null);
    setImageFailed(false);
    if (isHttpUrl(link.url)) {
      let p = previewCache.get(link.url);
      if (!p) {
        p = fetchLinkPreview(link.url).catch(() => null);
        previewCache.set(link.url, p);
      }
      p.then((data) => { if (alive && data) setPreview(data); });
    }
    return () => { alive = false; };
  }, [link.url]);

  let image: string | null = null;
  if (preview?.image) {
    try {
      const resolved = new URL(preview.image, link.url).toString();
      if (isHttpUrl(resolved)) image = resolved;
    } catch { /* fallback icon */ }
  }
  const fallback = link.snippet && link.snippet.trim() !== link.url ? link.snippet.trim() : '';
  const title = preview?.title?.trim() || fallback || link.domain;

  const open = async () => {
    setError(false);
    if (!isHttpUrl(link.url)) { setError(true); return; }
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(link.url, '_blank', 'noopener,noreferrer');
      else await Linking.openURL(link.url);
    } catch { setError(true); }
  };

  return (
    <Pressable onPress={() => { void open(); }} accessibilityRole="link" accessibilityLabel={'Open link ' + title}
      style={[s.linkRow, !first ? s.border : null]} testID="shared-media-external-link">
      {image && !imageFailed ? (
        <Image source={{ uri: image }} style={s.linkImage} resizeMode="cover" onError={() => setImageFailed(true)} />
      ) : (
        <View style={[s.linkImage, { alignItems: 'center', justifyContent: 'center' }]}><Feather name="globe" size={22} color="#111111" /></View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.name}>{title}</Text>
        <Text style={s.sub}>{link.domain}</Text>
        {meta ? <Text style={s.sub}>{meta}</Text> : null}
        {error ? <Text style={[s.sub, { color: '#C62F28' }]}>Couldn't open this link. Try again.</Text> : null}
      </View>
    </Pressable>
  );
}

export function sharedLinkMeta(link: SharedLinkItem, viewerId?: string | null, includeDomain = false): string {
  const sender = link.senderId && viewerId && link.senderId === viewerId ? 'You' : link.senderName;
  return [includeDomain ? link.domain : null, sharedMediaDate(link.createdAt), sender].filter(Boolean).join(' · ');
}


function fileExtension(f: SharedFileItem): string {
  const m = f.name.match(/\.([a-z0-9]{1,10})$/i);
  return m ? m[1].toUpperCase() : '';
}

export function SharedFileRow({ file, first }: { file: SharedFileItem; first: boolean }) {
  const { width } = useWindowDimensions();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const ext = fileExtension(file);
  const mime = String(file.mimeType || '').toLowerCase();
  const type = ext || (mime.includes('pdf') ? 'PDF' : mime.startsWith('image/') ? mime.slice(6).replace('jpeg', 'jpg').toUpperCase() : mime === 'text/plain' ? 'TXT' : 'File');
  const icon = /^image\//.test(mime) || /^(JPG|JPEG|PNG|GIF|WEBP|HEIC)$/.test(ext) ? 'image'
    : /^(XLS|XLSX|CSV)$/.test(ext) || mime.includes('spreadsheet') ? 'grid' : 'file-text';
  const bytes = file.sizeBytes;
  const size = !bytes ? '' : bytes < 1024 ? bytes + ' B' : bytes < 1024 * 1024 ? Math.round(bytes / 1024) + ' KB' : (bytes / (1024 * 1024)).toFixed(1) + ' MB';

  const open = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    let win: Window | null = null;
    try {
      // Open synchronously so browsers do not block the tab while a fresh URL is signed.
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        win = window.open('about:blank', '_blank');
        if (win) win.opener = null;
      }
      const url = await resolveSharedFileUrl(file);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if (win) win.location.replace(url);
        else throw new Error('Popup blocked');
      } else await Linking.openURL(url);
    } catch {
      try { win?.close(); } catch { /* already closed */ }
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.file, width <= 359 ? { gap: 8 } : null, !first ? s.border : null]} testID="shared-media-file">
      <View style={s.fileIcon}><Feather name={icon as any} size={20} color="#111111" /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <MiddleFileName name={file.name} />
        <Text style={s.sub}>{[size, type, sharedMediaDate(file.createdAt)].filter(Boolean).join(' · ')}</Text>
        {error ? <Text accessibilityRole="alert" style={[s.sub, { color: '#C62F28' }]}>Couldn't open this file. Try again.</Text> : null}
      </View>
      <Pressable onPress={() => { void open(); }} accessibilityRole="link" accessibilityLabel={'Open ' + file.name}
        accessibilityState={{ busy }} style={{ minWidth: 44, minHeight: 44, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Text style={[s.link, { textDecorationLine: 'underline' }]}>Open</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, minWidth: 0 },
  fileIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mini: { flexDirection: 'row', gap: 10, borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', borderRadius: 12, padding: 10, backgroundColor: '#FFFFFF', alignItems: 'center', minWidth: 0 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111111', ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as any) : {}), fontFamily: FONT },
  sub: { fontSize: 14, lineHeight: 20, color: '#4B5563', fontFamily: FONT },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#C62F28', fontFamily: FONT },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, minWidth: 0 },
  border: { borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)' },
  linkImage: { width: 40, height: 40, borderRadius: 10, flexShrink: 0, backgroundColor: '#F2F3F5' },
});
