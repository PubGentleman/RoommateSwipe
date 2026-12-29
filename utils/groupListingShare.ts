/**
 * Group apartment sharing (Dec 28 2026): pure helpers shared by mobile web, desktop web, native iOS and native Android.
 *
 * A shared listing is a normal text group message (message_type 'text', so no schema change) whose metadata carries
 * { kind: 'listing_share', listing_id }. The content is a readable fallback plus the public link, so older app
 * versions still show something useful. Pasted rhomeapp.io listing links are detected from the text.
 */
import { publicListingUrl } from './publicLinks';

export const LISTING_SHARE_KIND = 'listing_share';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** rhomeapp.io (or a subdomain / preview host) listing links: /l/<id> or /listing/<id>. */
const LINK_RE = new RegExp('(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*rhomeapp\\.io\\/(?:l|listing)\\/(' + UUID + ')\\b\\/?', 'gi');
const LINK_SPLIT_RE = new RegExp('((?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*rhomeapp\\.io\\/(?:l|listing)\\/' + UUID + '\\b\\/?)', 'gi');
const LINK_ONE_RE = new RegExp('^(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*rhomeapp\\.io\\/(?:l|listing)\\/(' + UUID + ')\\b\\/?$', 'i');

export interface ListingShareMeta {
  kind: typeof LISTING_SHARE_KIND;
  listing_id: string;
}

export function listingShareMetadata(listingId: string): ListingShareMeta {
  return { kind: LISTING_SHARE_KIND, listing_id: listingId };
}

export interface ShareableListingText {
  id: string;
  title?: string | null;
  rent?: number | null;
  neighborhood?: string | null;
  city?: string | null;
}

/** Readable fallback text stored as the message content. */
export function listingShareFallbackText(l: ShareableListingText): string {
  const price = l.rent && Number.isFinite(Number(l.rent)) ? '$' + Math.round(Number(l.rent)).toLocaleString('en-US') + '/mo' : '';
  const where = [l.neighborhood, l.city].filter((x) => !!x && String(x).trim()).join(', ');
  return [
    'Shared a listing: ' + (l.title && l.title.trim() ? l.title.trim() : 'Apartment listing'),
    [price, where].filter(Boolean).join(' · '),
    publicListingUrl(l.id),
  ].filter(Boolean).join('\n');
}

/** Listing ids linked in a message, in order, without duplicates. */
export function listingIdsInText(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const m of String(text).matchAll(LINK_RE)) {
    const id = m[1].toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** The listing a group message is about: explicit share metadata first, else the first pasted listing link. */
export function sharedListingIdOf(m: { content?: string | null; metadata?: any } | null | undefined): string | null {
  if (!m) return null;
  const meta = m.metadata;
  if (meta && typeof meta === 'object' && typeof meta.listing_id === 'string' && meta.kind === LISTING_SHARE_KIND) {
    return meta.listing_id.toLowerCase();
  }
  return listingIdsInText(m.content)[0] || null;
}

export type TextSegment = { type: 'text'; text: string } | { type: 'link'; text: string; listingId: string };

/** Split message text so listing links can be rendered as tappable links. */
export function splitListingLinks(text: string | null | undefined): TextSegment[] {
  const s = String(text ?? '');
  if (!s) return [];
  const parts = s.split(LINK_SPLIT_RE);
  const out: TextSegment[] = [];
  for (const p of parts) {
    if (!p) continue;
    const m = p.match(LINK_ONE_RE);
    if (m) out.push({ type: 'link', text: p, listingId: m[1].toLowerCase() });
    else out.push({ type: 'text', text: p });
  }
  return out;
}

export function hasListingLink(text: string | null | undefined): boolean {
  return listingIdsInText(text).length > 0;
}

/** True when the fallback text is our own share text (so the card can replace it instead of repeating it). */
export function isListingShareText(text: string | null | undefined): boolean {
  return /^Shared a listing: /.test(String(text ?? ''));
}

export type ListingAvailability = 'available' | 'unavailable' | 'blocked' | 'missing';

export interface SharedListing {
  id: string;
  title: string;
  rent: number | null;
  bedrooms: number | null;
  neighborhood: string | null;
  city: string | null;
  photo: string | null;
  hostId: string | null;
  lat: number | null;
  lng: number | null;
  coordinates: any;
  transitInfo: any;
  availability: ListingAvailability;
}

export function availabilityOf(row: any): ListingAvailability {
  if (!row) return 'missing';
  const active = row.is_active ?? true;
  const status = typeof row.status === 'string' ? row.status.toLowerCase() : '';
  if (
    !active ||
    row.is_paused ||
    row.is_rented ||
    row.is_archived ||
    row.deleted_at ||
    row.is_visible === false ||
    status === 'deleted' ||
    status === 'paused' ||
    status === 'inactive' ||
    status === 'archived'
  ) {
    return 'unavailable';
  }
  return 'available';
}

export function mapSharedListing(row: any): SharedListing {
  const photos = Array.isArray(row?.photos) ? row.photos.filter((p: any) => typeof p === 'string' && p) : [];
  const num = (v: any) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    id: String(row.id),
    title: row.title || 'Apartment listing',
    rent: num(row.rent),
    bedrooms: num(row.bedrooms),
    neighborhood: row.neighborhood || null,
    city: row.city || null,
    photo: photos[0] || null,
    hostId: row.host_id || null,
    lat: num(row.latitude ?? row.lat),
    lng: num(row.longitude ?? row.lng),
    coordinates: row.coordinates ?? null,
    transitInfo: row.transit_info ?? null,
    availability: availabilityOf(row),
  };
}

export function priceLabel(rent: number | null): string {
  return rent && rent > 0 ? '$' + Math.round(rent).toLocaleString('en-US') + '/mo' : 'Price on request';
}

export function bedsLabel(beds: number | null): string | null {
  if (beds === null || beds === undefined) return null;
  if (beds === 0) return 'Studio';
  return beds + (beds === 1 ? ' bed' : ' beds');
}

export function placeLabel(l: { neighborhood: string | null; city: string | null }): string {
  return [l.neighborhood, l.city && l.city !== l.neighborhood ? l.city : null].filter(Boolean).join(', ');
}
