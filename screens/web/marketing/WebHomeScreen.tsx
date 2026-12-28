import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, Image as RNImage } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveAppRole, ROLE_HOME_WEB } from '../../../utils/roleAccess';
import { HOME_REDESIGN_CSS, HOME_REDESIGN_HTML } from '../../../components/web/homeRedesignMarkup';
import { supabase } from '../../../lib/supabase';
import { pickHeroListing } from '../../../utils/heroH1';
import { HOME_CITY_AREAS_CSS, withHomeCityAreas } from '../../../components/web/homeCityAreas';
import { cityAreaPhotoSource } from '../../../components/cityAreas/cityAreaPhotos';
import { cityAreaPath, getCityArea } from '../../../constants/cityAreas';

// Designer & Marketer feature-forward home (Dec 27 2026). Web only; the markup/CSS come from the
// approved mockups and are scoped under .rh-home so nothing leaks into the rest of the app.
const logoOnLight = require('../../../assets/web/rhome-logo-onlight.png');
const PHOTOS: Record<string, any> = {
  'williamsburg-living': require('../../../assets/web/home/williamsburg-living.jpg'),
  'crown-heights-kitchen': require('../../../assets/web/home/crown-heights-kitchen.jpg'),
  'astoria-bedroom': require('../../../assets/web/home/astoria-bedroom.jpg'),
  'east-village-apt': require('../../../assets/web/home/east-village-apt.jpg'),
  'bedstuy-bedroom': require('../../../assets/web/home/bedstuy-bedroom.jpg'),
  'nyc-neighborhood-golden': require('../../../assets/web/home/nyc-neighborhood-golden.jpg'),
  // Option H1 hero sample cards (Designer mockup photos).
  'listing2_1': require('../../../assets/web/home/listing2_1.jpg'),
  'renter2_1': require('../../../assets/web/home/renter2_1.jpg'),
};

function assetUri(mod: any): string {
  if (!mod) return '';
  if (typeof mod === 'string') return mod;
  if (typeof mod === 'object') {
    if (typeof mod.uri === 'string') return mod.uri;
    if (mod.default) return assetUri(mod.default);
  }
  try {
    const r = (RNImage as any).resolveAssetSource?.(mod);
    if (r?.uri) return r.uri;
  } catch { /* no-op */ }
  return '';
}


// Option H1 (Dec 27 2026): show real live NYC listings first; the sample cards stay only as a fallback.
const HERO_LIVE_COLUMNS = 'id,title,rent,price,neighborhood,city,room_type,listing_type,bedrooms,bathrooms,available_date,photos,transit_info';
function isWholeUnit(l: any): boolean {
  const t = String(l?.listing_type || l?.room_type || '').toLowerCase();
  return t.includes('entire') || t.includes('whole') || t.includes('apartment');
}

function money(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function shortDate(d: unknown): string {
  if (!d || typeof d !== 'string') return '';
  const dt = new Date(d.length === 10 ? d + 'T12:00:00' : d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function transitLine(l: any): string {
  const stops = Array.isArray(l?.transit_info?.stops) ? l.transit_info.stops : [];
  const subway = stops.find((s: any) => String(s?.type || '').toLowerCase() === 'subway' && s?.name);
  if (!subway) return '';
  const lines = Array.isArray(subway.lines) ? subway.lines.filter(Boolean).slice(0, 3) : [];
  const colors: Record<string, string> = { G: '#6CBE45', L: '#A7A9AC', M: '#FF6319', J: '#996633', Z: '#996633', A: '#0039A6', C: '#0039A6', E: '#0039A6', B: '#FF6319', D: '#FF6319', F: '#FF6319', N: '#FCCC0A', Q: '#FCCC0A', R: '#FCCC0A', W: '#FCCC0A', '1': '#EE352E', '2': '#EE352E', '3': '#EE352E', '4': '#00933C', '5': '#00933C', '6': '#00933C', '7': '#B933AD' };
  const bullets = lines.map((ln: string) => '<span class="h1-b" style="background:' + (colors[String(ln).toUpperCase()] || '#A7A9AC') + '">' + esc(ln) + '</span>').join('');
  const mi = typeof subway.distanceMi === 'number' ? subway.distanceMi : null;
  const walk = mi != null ? ' · ' + Math.max(1, Math.round(mi * 20)) + ' min walk' : '';
  return '<span class="h1-bul">' + bullets + '</span><span>' + esc(subway.name) + esc(walk) + '</span>';
}

function applyLiveListing(root: HTMLElement, l: any) {
  const card = root.querySelector<HTMLAnchorElement>('[data-hero-listing]');
  const hero = root.querySelector<HTMLElement>('[data-hero="h1"]');
  if (!card || !hero || !l) return;
  const photos: string[] = (l.photos || []).filter((p: unknown) => typeof p === 'string' && /^https?:\/\//.test(p));
  if (!photos.length) return;
  const img = card.querySelector<HTMLImageElement>('[data-hero-photo]');
  if (img) { img.src = photos[0]; img.alt = String(l.title || 'NYC listing') + ' photo'; }
  const rent = Number(l.rent ?? l.price);
  const whole = isWholeUnit(l);
  const set = (sel: string, text: string) => { const el = card.querySelector<HTMLElement>(sel); if (el) el.textContent = text; };
  set('[data-hero-unit]', whole ? 'Whole unit' : 'Private room');
  const count = card.querySelector<HTMLElement>('[data-hero-count]');
  if (count) { if (photos.length > 1) count.textContent = '1/' + photos.length; else count.style.display = 'none'; }
  const price = card.querySelector<HTMLElement>('[data-hero-price]');
  if (price) price.innerHTML = esc(money(rent)) + '<small>/mo</small>';
  set('[data-hero-hood]', String(l.neighborhood || l.city || 'New York City'));
  set('[data-hero-title]', String(l.title || 'NYC listing'));
  const meta = card.querySelector<HTMLElement>('[data-hero-meta]');
  if (meta) {
    const beds = Number(l.bedrooms);
    const baths = Number(l.bathrooms);
    const parts: string[] = [];
    if (whole) {
      parts.push(beds > 0 ? beds + 'BR' : 'Studio');
      if (baths > 0) parts.push(baths + 'BA');
    } else {
      parts.push('Private room');
    }
    const avail = shortDate(l.available_date);
    if (avail) parts.push('Available ' + avail);
    let out = esc(parts.join(' · '));
    if (whole && beds >= 2) out += (parts.length ? ' · ' : '') + '<span class="h1-pp">~' + esc(money(rent / beds)) + '/person</span>';
    meta.innerHTML = out;
  }
  const transit = card.querySelector<HTMLElement>('[data-hero-transit]');
  if (transit) {
    const t = transitLine(l);
    if (t) transit.innerHTML = t;
    else transit.innerHTML = '<span>' + esc([l.neighborhood, l.city].filter(Boolean).join(', ') || 'New York City') + '</span>';
  }
  card.href = '/l/' + encodeURIComponent(String(l.id));
  card.setAttribute('aria-label', 'Open ' + String(l.title || 'this listing'));
  hero.setAttribute('data-inventory', 'live');
}

const ROUTE_BY_PATH: Record<string, string> = {
  '/': 'WebHome',
  '/pricing': 'WebPricing',
  '/about': 'WebAbout',
  '/login': 'Login',
  '/signup': 'WebSignUp',
  '/discover': 'WebDiscover',
  '/privacy': 'WebPrivacyPolicy',
  '/terms': 'WebTermsOfService',
  '/fair-housing': 'WebTermsOfService',
  '/WebCreateListing': 'WebCreateListing',
};

export default function WebHomeScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const hostRef = useRef<HTMLDivElement | null>(null);

  const html = useMemo(() => {
    let out = HOME_REDESIGN_HTML.split('{{logo}}').join(assetUri(logoOnLight));
    for (const [k, mod] of Object.entries(PHOTOS)) out = out.split('{{' + k + '}}').join(assetUri(mod));
    return withHomeCityAreas(out, (asset) => assetUri(cityAreaPhotoSource(asset)));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = hostRef.current;
    if (!root) return;

    const go = (key: string, params?: Record<string, unknown>) => {
      try { navigation.navigate(key, params); } catch { /* no-op */ }
    };

    const closeMenu = () => {
      const menu = root.querySelector<HTMLElement>('#rh-home-menu');
      const btn = root.querySelector<HTMLElement>('.menu-btn');
      menu?.classList.remove('open');
      menu?.setAttribute('hidden', '');
      btn?.setAttribute('aria-expanded', 'false');
      btn?.setAttribute('aria-label', 'Open menu');
    };

    const scrollToId = (id: string) => {
      const el = root.querySelector<HTMLElement>('#' + CSS.escape(id));
      if (!el) return;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    };

    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const menuBtn = target.closest<HTMLElement>('.menu-btn');
      if (menuBtn && root.contains(menuBtn)) {
        ev.preventDefault();
        const menu = root.querySelector<HTMLElement>('#rh-home-menu');
        const open = !menu?.classList.contains('open');
        if (open) {
          menu?.classList.add('open');
          menu?.removeAttribute('hidden');
        } else {
          closeMenu();
        }
        if (open) {
          menuBtn.setAttribute('aria-expanded', 'true');
          menuBtn.setAttribute('aria-label', 'Close menu');
        }
        return;
      }
      const a = target.closest<HTMLAnchorElement>('a[href]');
      if (!a || !root.contains(a)) return;
      // Let modified clicks (new tab, etc.) use the real href.
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
      const href = a.getAttribute('href') || '';
      ev.preventDefault();
      closeMenu();
      if (href.startsWith('#')) {
        scrollToId(href.slice(1));
        return;
      }
      const [path, query] = href.split('?');
      if (path === '/' ) {
        if (user) {
          const home = ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore';
          go(home);
        } else {
          window.scrollTo?.({ top: 0 });
          root.querySelector<HTMLElement>('.rh-home')?.scrollIntoView({ block: 'start' });
        }
        return;
      }
      if (path.startsWith('/l/')) {
        const listingId = decodeURIComponent(path.slice(3));
        if (listingId) go('WebListingDetail', { listingId });
        return;
      }
      const areasBase = cityAreaPath();
      if (path === areasBase) { go('WebCityAreas'); return; }
      if (path.startsWith(areasBase + '/')) {
        const area = getCityArea(path.slice(areasBase.length + 1));
        if (area) go('WebCityArea', { slug: area.slug });
        return;
      }
      const key = ROUTE_BY_PATH[path];
      if (!key) return;
      if (key === 'WebDiscover') {
        const q = query ? new URLSearchParams(query).get('q') : null;
        go('WebDiscover', q ? { q } : undefined);
        return;
      }
      go(key);
    };

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') closeMenu();
    };

    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKey);
    };
  }, [navigation, user]);


  // Option H1: swap the sample listing card for a real live NYC listing when inventory is available.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = hostRef.current;
    if (!root) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('listings')
          .select(HERO_LIVE_COLUMNS)
          .eq('is_active', true)
          .eq('is_rented', false)
          .eq('is_paused', false)
          .order('created_at', { ascending: false })
          .limit(24);
        if (cancelled || error || !data) return;
        const pick = pickHeroListing(data as any[]);
        if (pick) applyLiveListing(root, pick);
      } catch { /* keep the fallback sample cards */ }
    })();
    return () => { cancelled = true; };
  }, [html]);

  if (Platform.OS !== 'web') return null;

  return React.createElement(
    'div',
    { ref: hostRef, className: 'rh-home-host', style: { width: '100%', minHeight: '100%', overflowY: 'auto', background: '#F2F3F5' } },
    React.createElement('style', { dangerouslySetInnerHTML: { __html: HOME_REDESIGN_CSS + HOME_CITY_AREAS_CSS } }),
    React.createElement('div', { className: 'rh-home', dangerouslySetInnerHTML: { __html: html } }),
  );
}
