import { useEffect, useState, useCallback } from 'react';
import { getListings } from '../../services/listingService';

export type WebListingBeds = 'studio' | '1' | '2' | '3+';

export type WebListing = {
  id: string;
  price: string;
  rent: number;
  neighborhood: string;
  meta: string;
  photo?: string;
  grad: [string, string];
  type: 'Entire Unit' | 'Private Room' | 'Shared Room';
  beds: WebListingBeds;
  amenities: string[];
  badge?: string;
  featured?: boolean;
  createdAt?: string;
};

const GRADIENTS: [string, string][] = [
  ['#FF6B6B', '#FFA500'],
  ['#4ECDC4', '#5B7FFF'],
  ['#3ECF8E', '#4ECDC4'],
  ['#5B7FFF', '#A855F7'],
  ['#FFA500', '#FF6B6B'],
  ['#E85555', '#A855F7'],
  ['#A855F7', '#FF6B6B'],
  ['#5B7FFF', '#3ECF8E'],
];

function pickGradient(id: string): [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

function formatPrice(rent: number): string {
  if (!Number.isFinite(rent) || rent <= 0) return 'Price on request';
  return `$${rent.toLocaleString('en-US')}/mo`;
}

function formatType(roomType?: string): WebListing['type'] {
  const r = (roomType || '').toLowerCase();
  if (r === 'private' || r === 'room') return 'Private Room';
  if (r === 'shared') return 'Shared Room';
  return 'Entire Unit';
}

function formatMeta(l: any): string {
  const room = formatType(l.room_type);
  const parts: string[] = [];
  if (room === 'Entire Unit') {
    if (l.bedrooms != null) parts.push(`${l.bedrooms}BR`);
    if (l.bathrooms != null) parts.push(`${l.bathrooms}BA`);
  } else {
    parts.push(room);
  }
  if (l.sqft) parts.push(`${l.sqft} sqft`);
  return parts.join(' · ') || room;
}

function formatBeds(l: any): WebListingBeds {
  const b = Number(l.bedrooms);
  if (!Number.isFinite(b) || b <= 0) return 'studio';
  if (b === 1) return '1';
  if (b === 2) return '2';
  return '3+';
}

export function mapToWebListing(l: any): WebListing {
  const photo = Array.isArray(l.photos) && l.photos.length > 0 ? l.photos[0] : undefined;
  return {
    id: String(l.id),
    rent: l.rent || 0,
    price: formatPrice(l.rent || 0),
    neighborhood: l.neighborhood || l.city || 'Location TBD',
    meta: formatMeta(l),
    photo,
    grad: pickGradient(String(l.id)),
    type: formatType(l.room_type),
    beds: formatBeds(l),
    amenities: Array.isArray(l.amenities) ? l.amenities.filter((a: any) => typeof a === 'string') : [],
    badge: l.is_featured ? 'Featured' : undefined,
    featured: !!l.is_featured,
    createdAt: l.created_at,
  };
}

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

export function useWebListings() {
  const [listings, setListings] = useState<WebListing[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    setError(null);
    try {
      const { data } = await getListings({ pageSize: 50 });
      setListings((data || []).map(mapToWebListing));
      setState('ready');
    } catch (e: any) {
      setError(e?.message || 'Could not load listings');
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { listings, state, error, reload: load };
}
