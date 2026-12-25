/**
 * Products & Pricing (Admin Dashboard Phase 2). Pure helpers shared by the /admin UI and tests.
 * The database (public.admin_product_configs + admin_update_product_config) re-validates everything.
 */

export type ProductCategory = 'gate' | 'boost' | 'addon' | 'subscription';

export interface ProductPriceTier {
  id: string;
  label: string;
  quantity?: number | null;
  price_cents: number;
}

export interface AdminProductConfig {
  key: string;
  label: string;
  description: string;
  category: ProductCategory;
  is_enabled: boolean;
  prices: ProductPriceTier[];
  billing_period: 'one_time' | 'month' | null;
  included_super_interests: number | null;
  sort_order: number;
  updated_at: string;
  updated_by: string | null;
  updated_by_email: string | null;
}

export const MAX_PRICE_CENTS = 1_000_000; // $10,000.00

/** Errol's locked free NYC beta state: every paid product OFF, with the approved prices. */
export const LOCKED_BETA_PRODUCT_DEFAULTS: ReadonlyArray<Pick<AdminProductConfig,
  'key' | 'label' | 'category' | 'is_enabled' | 'prices' | 'billing_period' | 'included_super_interests'>> = [
  { key: 'paywall', label: 'Subscription paywall', category: 'gate', is_enabled: false, prices: [], billing_period: null, included_super_interests: null },
  { key: 'renter_profile_boost', label: 'Renter profile boost', category: 'boost', is_enabled: false, billing_period: 'one_time', included_super_interests: null,
    prices: [{ id: 'quick', label: '24 hours', price_cents: 199 }, { id: 'standard', label: '3 days', price_cents: 399 }, { id: 'extended', label: '7 days', price_cents: 599 }] },
  { key: 'host_listing_boost', label: 'Host listing boost', category: 'boost', is_enabled: false, billing_period: 'one_time', included_super_interests: null,
    prices: [{ id: 'quick', label: '24 hours', price_cents: 299 }, { id: 'standard', label: '3 days', price_cents: 499 }, { id: 'extended', label: '7 days', price_cents: 799 }] },
  { key: 'pass_24h', label: '24-Hour Pass', category: 'addon', is_enabled: false, billing_period: 'one_time', included_super_interests: null,
    prices: [{ id: 'pass', label: '24-hour pass', price_cents: 299 }] },
  { key: 'message_credits', label: 'Message credits', category: 'addon', is_enabled: false, billing_period: 'one_time', included_super_interests: null,
    prices: [{ id: 'mc_1', label: '1 credit', quantity: 1, price_cents: 99 }, { id: 'mc_3', label: '3 credits', quantity: 3, price_cents: 199 }, { id: 'mc_10', label: '10 credits', quantity: 10, price_cents: 499 }] },
  { key: 'super_interest_packs', label: 'Super Interest packs', category: 'addon', is_enabled: false, billing_period: 'one_time', included_super_interests: null,
    prices: [{ id: 'si_1', label: '1 Super Interest', quantity: 1, price_cents: 99 }, { id: 'si_3', label: '3 Super Interests', quantity: 3, price_cents: 199 }, { id: 'si_10', label: '10 Super Interests', quantity: 10, price_cents: 499 }] },
  { key: 'renter_plus', label: 'Renter Plus', category: 'subscription', is_enabled: false, billing_period: 'month', included_super_interests: 2,
    prices: [{ id: 'monthly', label: 'Monthly', price_cents: 1499 }] },
  { key: 'renter_elite', label: 'Renter Elite', category: 'subscription', is_enabled: false, billing_period: 'month', included_super_interests: 5,
    prices: [{ id: 'monthly', label: 'Monthly', price_cents: 2999 }] },
];

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  gate: 'Monetization gate',
  boost: 'Paid boost',
  addon: 'Paid add-on',
  subscription: 'Subscription',
};

/** Format integer cents as USD, e.g. 199 -> "$1.99". */
export function formatCentsUsd(cents: number): string {
  if (!Number.isFinite(cents)) return '—';
  return '$' + (Math.round(cents) / 100).toFixed(2);
}

/**
 * Parse a dollar text input ("1.99", "$1.99", "2", "0.5") into integer cents.
 * Rejects negatives, more than 2 decimals, non-numeric text, and amounts above MAX_PRICE_CENTS.
 */
export function parseDollarsToCents(input: string): { ok: true; cents: number } | { ok: false; error: string } {
  const raw = String(input ?? '').trim().replace(/^\$/, '').trim();
  if (!raw) return { ok: false, error: 'Enter a price.' };
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    if (/^-/.test(raw)) return { ok: false, error: 'Price cannot be negative.' };
    return { ok: false, error: 'Enter a price in dollars, like 1.99 (at most 2 decimals).' };
  }
  const [whole, frac = ''] = raw.split('.');
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return { ok: false, error: 'Price is too large.' };
  if (cents > MAX_PRICE_CENTS) return { ok: false, error: 'Price cannot be more than $10,000.00.' };
  return { ok: true, cents };
}

export function centsToDollarInput(cents: number): string {
  return (Math.round(cents) / 100).toFixed(2);
}

/** Server-mirroring validation of a prices array. */
export function validatePriceTiers(prices: unknown): { ok: true; prices: ProductPriceTier[] } | { ok: false; error: string } {
  if (!Array.isArray(prices)) return { ok: false, error: 'Prices must be a list.' };
  if (prices.length > 12) return { ok: false, error: 'Too many price tiers.' };
  const seen = new Set<string>();
  const out: ProductPriceTier[] = [];
  for (const p of prices as any[]) {
    if (!p || typeof p !== 'object') return { ok: false, error: 'Invalid price tier.' };
    const id = String(p.id ?? '');
    if (!/^[a-z0-9_]{1,32}$/.test(id) || seen.has(id)) return { ok: false, error: 'Invalid price tier id.' };
    const label = String(p.label ?? '').trim();
    if (!label || label.length > 60) return { ok: false, error: 'Each price tier needs a label.' };
    const cents = p.price_cents;
    if (typeof cents !== 'number' || !Number.isInteger(cents)) return { ok: false, error: 'Prices must be whole cents.' };
    if (cents < 0) return { ok: false, error: 'Price cannot be negative.' };
    if (cents > MAX_PRICE_CENTS) return { ok: false, error: 'Price cannot be more than $10,000.00.' };
    const tier: ProductPriceTier = { id, label, price_cents: cents };
    if (p.quantity !== undefined && p.quantity !== null) {
      if (typeof p.quantity !== 'number' || !Number.isInteger(p.quantity) || p.quantity < 1 || p.quantity > 10000) {
        return { ok: false, error: 'Invalid quantity.' };
      }
      tier.quantity = p.quantity;
    }
    seen.add(id);
    out.push(tier);
  }
  return { ok: true, prices: out };
}

/** Build the updated tier list from per-tier dollar drafts keyed by tier id. */
export function buildPricesFromDrafts(
  current: ProductPriceTier[],
  drafts: Record<string, string>,
): { ok: true; prices: ProductPriceTier[]; changed: boolean } | { ok: false; error: string } {
  const next: ProductPriceTier[] = [];
  for (const t of current) {
    const draft = drafts[t.id];
    if (draft === undefined) { next.push({ ...t }); continue; }
    const parsed = parseDollarsToCents(draft);
    if (!parsed.ok) return { ok: false, error: t.label + ': ' + parsed.error };
    next.push({ ...t, price_cents: parsed.cents });
  }
  const v = validatePriceTiers(next);
  if (!v.ok) return v;
  const changed = next.some((t, i) => t.price_cents !== current[i].price_cents);
  return { ok: true, prices: v.prices, changed };
}

export interface ProductChangePlan {
  key: string;
  nextEnabled: boolean | null;   // null = unchanged
  nextPrices: ProductPriceTier[] | null;
  enabling: boolean;             // turning a paid product ON -> needs explicit confirmation
  disabling: boolean;
}

/** Work out what a save would change; returns an error when nothing changes or input is invalid. */
export function planProductChange(
  product: AdminProductConfig,
  intent: { toggleTo?: boolean; priceDrafts?: Record<string, string> },
): { ok: true; plan: ProductChangePlan } | { ok: false; error: string } {
  let nextEnabled: boolean | null = null;
  if (intent.toggleTo !== undefined && intent.toggleTo !== product.is_enabled) nextEnabled = intent.toggleTo;
  let nextPrices: ProductPriceTier[] | null = null;
  if (intent.priceDrafts) {
    const built = buildPricesFromDrafts(product.prices, intent.priceDrafts);
    if (!built.ok) return built;
    if (built.changed) nextPrices = built.prices;
  }
  if (nextEnabled === null && nextPrices === null) return { ok: false, error: 'Nothing changed.' };
  return {
    ok: true,
    plan: {
      key: product.key,
      nextEnabled,
      nextPrices,
      enabling: nextEnabled === true,
      disabling: nextEnabled === false,
    },
  };
}

export function validateChangeReason(reason: string): { ok: true; reason: string } | { ok: false; error: string } {
  const r = String(reason ?? '').trim();
  if (r.length < 3) return { ok: false, error: 'A reason (at least 3 characters) is required for every change.' };
  if (r.length > 500) return { ok: false, error: 'Reason must be 500 characters or fewer.' };
  return { ok: true, reason: r };
}

/** Human summary of a product's prices, e.g. "$1.99 / $3.99 / $5.99" or "$14.99/mo". */
export function summarizePrices(p: Pick<AdminProductConfig, 'prices' | 'billing_period'>): string {
  if (!p.prices.length) return 'No price';
  const suffix = p.billing_period === 'month' ? '/mo' : '';
  return p.prices.map((t) => formatCentsUsd(t.price_cents) + suffix).join(' / ');
}

/** Count of products currently ON (for the beta status banner). */
export function countEnabledProducts(rows: Pick<AdminProductConfig, 'is_enabled'>[]): number {
  return rows.filter((r) => r.is_enabled).length;
}
