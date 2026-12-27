import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, Image as RNImage } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveAppRole, ROLE_HOME_WEB } from '../../../utils/roleAccess';
import { HOME_REDESIGN_CSS, HOME_REDESIGN_HTML } from '../../../components/web/homeRedesignMarkup';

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
    return out;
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

  if (Platform.OS !== 'web') return null;

  return React.createElement(
    'div',
    { ref: hostRef, className: 'rh-home-host', style: { width: '100%', minHeight: '100%', overflowY: 'auto', background: '#F2F3F5' } },
    React.createElement('style', { dangerouslySetInnerHTML: { __html: HOME_REDESIGN_CSS } }),
    React.createElement('div', { className: 'rh-home', dangerouslySetInnerHTML: { __html: html } }),
  );
}
