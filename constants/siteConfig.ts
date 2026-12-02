import site from '../config/site.json';

/** Public-site settings (see config/site.json). Anything still in [brackets] is a placeholder for Errol. */
export const SITE = site as {
  siteName: string;
  siteUrl: string;
  allowIndexing: boolean;
  contactEmail: string;
  social: { x: string; instagram: string; linkedin: string };
};

export const isPlaceholder = (v?: string | null): boolean => !v || /^\s*\[/.test(v);

/** Returns the URL only when it is a real http(s) link, never a [placeholder]. */
export function realUrl(v?: string | null): string | null {
  if (!v || isPlaceholder(v)) return null;
  return /^https?:\/\//i.test(v) ? v : null;
}

export const SOCIAL_LINKS: { key: 'x' | 'instagram' | 'linkedin'; label: string; url: string | null }[] = [
  { key: 'x', label: 'X', url: realUrl(SITE.social.x) },
  { key: 'instagram', label: 'Instagram', url: realUrl(SITE.social.instagram) },
  { key: 'linkedin', label: 'LinkedIn', url: realUrl(SITE.social.linkedin) },
];

export const CONTACT_EMAIL: string | null = isPlaceholder(SITE.contactEmail) ? null : SITE.contactEmail;
