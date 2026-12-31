/**
 * Per-page browser titles + meta description for the web build.
 * Before this, every route showed the React Navigation screen name ("WebHome", "WebPricing") as the tab title.
 * Copy here is page-name only (no marketing claims, no legal or pricing wording).
 */
import { Platform } from 'react-native';
import { SITE } from '../constants/siteConfig';
import { cityAreaPath, getCityArea, getCityMarket } from '../constants/cityAreas';

export const DEFAULT_DESCRIPTION = 'Find roommates and rooms in New York City.';

type Meta = { title: string; description?: string };

const BRAND = SITE.siteName;
const t = (title: string, description?: string): Meta => ({ title: `${title} | ${BRAND}`, description });

/** Route name -> title/description. Anything not listed gets its title from titleFromRouteName(). */
export const ROUTE_META: Record<string, Meta> = {
  WebHome: { title: `${BRAND} — NYC Roommate Matching & Rooms`, description: DEFAULT_DESCRIPTION },
  WebHowItWorks: t('How It Works', 'How Rhome helps you find roommates and apartments together.'),
  WebPricing: t('Pricing', 'Rhome plans and pricing.'),
  WebAbout: t('About', 'About Rhome.'),
  WebDownload: t('Get the app', 'Get the Rhome app. Use Rhome on the web today.'),
  WebFAQ: t('FAQ', 'Answers to common questions about Rhome.'),
  WebContact: t('Contact', 'Contact the Rhome team.'),
  WebCityAreas: t(getCityMarket().seoTitle, getCityMarket().seoDescription),
  WebCityArea: t(getCityMarket().seoTitle, getCityMarket().seoDescription),
  WebPrivacyPolicy: t('Privacy Policy'),
  WebTermsOfService: t('Terms of Service'),
  WebSignUp: t('Create your account', 'Create a Rhome account.'),
  Login: t('Log in', 'Log in to Rhome.'),
  WebForgotPassword: t('Reset your password'),
  WebNewPassword: t('Choose a new password'),
  WebResetEmailSent: t('Check your email'),
  WebExplore: t('Explore apartments'),
  WebRoommates: t('Find roommates'),
  WebGroups: t('Groups'),
  WebMessages: t('Messages'),
  WebProfile: t('Profile'),
  WebSettings: t('Settings'),
  WebPlans: t('Plans'),
  WebEvents: t('Events'),
  WebAcceptGroupInvite: t('Group invite'),
  WebAdmin: t('Admin'),
  NotFound: t('Page not found'),
};

/** "WebHostPricing" -> "Host Pricing". Fallback so a new screen never shows its internal name. */
export function titleFromRouteName(name: string): string {
  const base = name.replace(/^Web/, '').replace(/Screen$/, '');
  const spaced = base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim();
  return spaced || BRAND;
}

export function metaForRoute(name?: string | null, params?: { slug?: string } | null): Meta {
  if (!name) return ROUTE_META.WebHome;
  if (name === 'WebCityArea') {
    const area = getCityArea(params?.slug);
    if (area) return t(area.seoTitle, area.seoDescription);
    if (params?.slug) return ROUTE_META.NotFound;
  }
  return ROUTE_META[name] ?? { title: `${titleFromRouteName(name)} | ${BRAND}` };
}

/** Screens that are signed-out visitor pages with a public URL. */
export const PUBLIC_PATHS: Record<string, string> = {
  WebHome: '/',
  WebHowItWorks: '/how-it-works',
  WebPricing: '/pricing',
  WebAbout: '/about',
  WebDownload: '/download',
  WebFAQ: '/faq',
  WebContact: '/contact',
  WebCityAreas: cityAreaPath(),
  WebPrivacyPolicy: '/privacy',
  WebTermsOfService: '/terms',
  WebSignUp: '/signup',
  Login: '/login',
};

function setMeta(attr: 'name' | 'property', key: string, value: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

/** Apply title, description, og tags and the robots tag for a route. Safe to call on every navigation. */
export function applyWebMeta(routeName?: string | null, params?: { slug?: string } | null): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const m = metaForRoute(routeName, params);
  document.title = m.title;
  const desc = m.description ?? DEFAULT_DESCRIPTION;
  setMeta('name', 'description', desc);
  setMeta('property', 'og:title', m.title);
  setMeta('property', 'og:description', desc);
  setMeta('name', 'robots', SITE.allowIndexing ? 'index, follow' : 'noindex, nofollow');
}
