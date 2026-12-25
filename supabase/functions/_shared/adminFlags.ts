/**
 * Shared typed defaults and bounds validation for public.app_feature_flags.
 * Kept strictly backwards-compatible with _shared/featureFlags.ts.
 *
 * Beta defaults (non-negotiable):
 *   paywall_enabled = false, paid_boosts_enabled = false, paid_addons_enabled = false,
 *   maintenance_mode = false, nyc_only_beta = true, min_age = 18,
 *   ny_deposit_cap_enforced = true, max_group_size = 4, announcement_banner = "".
 */

export type FlagCategory = 'kill_switch' | 'monetization' | 'beta_rule' | 'ui_banner';
export type FlagValueType = 'boolean' | 'integer' | 'text' | 'json';

export interface AdminFlagDef {
  key: string;
  category: FlagCategory;
  value_type: FlagValueType;
  defaultValue: boolean | number | string;
  label: string;
  description: string;
  high_risk: boolean;
}

export const ADMIN_FLAG_DEFINITIONS: readonly AdminFlagDef[] = [
  { key: 'groups_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'Roommate groups', description: 'Allow creating and joining roommate groups.', high_risk: false },
  { key: 'super_interests_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'Super Interests', description: 'Allow sending Super Interests in discovery.', high_risk: false },
  { key: 'matching_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'Matching & swiping', description: 'Master switch for renter and host matching.', high_risk: true },
  { key: 'support_chat_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'In-app support chat', description: 'Allow users to open in-app support threads.', high_risk: false },
  { key: 'maintenance_mode', category: 'kill_switch', value_type: 'boolean', defaultValue: false, label: 'Maintenance mode', description: 'Shows maintenance notice and pauses non-admin activity.', high_risk: true },
  { key: 'signups_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'New signups', description: 'Allow new accounts to register on web and iOS.', high_risk: true },
  { key: 'messaging_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'Direct messaging', description: 'Allow sending messages in matched threads.', high_risk: true },
  { key: 'pi_ai_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'Pi AI assistant', description: 'Enable Pi matching assistant and AI helpers.', high_risk: false },
  { key: 'listing_publishing_enabled', category: 'kill_switch', value_type: 'boolean', defaultValue: true, label: 'Listing publishing', description: 'Allow hosts to publish new listings.', high_risk: false },
  { key: 'paywall_enabled', category: 'monetization', value_type: 'boolean', defaultValue: false, label: 'Subscription paywall', description: 'Keep OFF for free beta. Turns on Plus/Elite paywall gates.', high_risk: true },
  { key: 'paid_boosts_enabled', category: 'monetization', value_type: 'boolean', defaultValue: false, label: 'Paid listing boosts', description: 'Keep OFF for free beta. Turns on host boost checkout.', high_risk: true },
  { key: 'paid_addons_enabled', category: 'monetization', value_type: 'boolean', defaultValue: false, label: 'Paid add-on packs', description: 'Keep OFF for free beta. Turns on paid Super Interest packs.', high_risk: true },
  { key: 'invite_only_beta', category: 'beta_rule', value_type: 'boolean', defaultValue: false, label: 'Invite-only beta', description: 'Require a beta invite code for new signups.', high_risk: false },
  { key: 'nyc_only_beta', category: 'beta_rule', value_type: 'boolean', defaultValue: true, label: 'NYC-only beta', description: 'Restrict discovery and publishing to NYC beta area.', high_risk: false },
  { key: 'min_age', category: 'beta_rule', value_type: 'integer', defaultValue: 18, label: 'Minimum age', description: 'Legal floor: must stay >= 18.', high_risk: true },
  { key: 'ny_deposit_cap_enforced', category: 'beta_rule', value_type: 'boolean', defaultValue: true, label: 'NY 1-month deposit cap', description: 'Enforce NY HSTPA 1-month security deposit cap.', high_risk: true },
  { key: 'max_group_size', category: 'beta_rule', value_type: 'integer', defaultValue: 4, label: 'Max group size', description: 'Allowed range: 2 to 12 members per group.', high_risk: false },
  { key: 'announcement_banner', category: 'ui_banner', value_type: 'text', defaultValue: '', label: 'Announcement banner', description: 'Optional top banner shown to users (max 280 chars).', high_risk: false },
];

export const ADMIN_FLAG_DEFAULTS: Record<string, boolean | number | string> = Object.fromEntries(
  ADMIN_FLAG_DEFINITIONS.map((d) => [d.key, d.defaultValue]),
);

export function validateAdminFlagValue(
  key: string,
  value: unknown,
  reason?: string,
): { ok: true; value: boolean | number | string } | { ok: false; error: string } {
  const def = ADMIN_FLAG_DEFINITIONS.find((d) => d.key === key);
  if (!def) return { ok: false, error: `Unknown flag: ${key}` };
  if (typeof reason === 'string' && reason.trim().length < 3) {
    return { ok: false, error: 'A reason (at least 3 characters) is required.' };
  }
  if (def.value_type === 'boolean') {
    if (typeof value !== 'boolean') return { ok: false, error: 'Value must be true or false.' };
    return { ok: true, value };
  }
  if (def.value_type === 'integer') {
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      return { ok: false, error: 'Value must be a whole number.' };
    }
    if (key === 'min_age' && value < 18) return { ok: false, error: 'Minimum age cannot be lower than 18.' };
    if (key === 'max_group_size' && (value < 2 || value > 12)) {
      return { ok: false, error: 'Max group size must be between 2 and 12.' };
    }
    return { ok: true, value };
  }
  if (def.value_type === 'text') {
    if (typeof value !== 'string') return { ok: false, error: 'Value must be text.' };
    if (key === 'announcement_banner' && value.length > 280) {
      return { ok: false, error: 'Announcement banner must be 280 characters or fewer.' };
    }
    return { ok: true, value };
  }
  return { ok: false, error: 'Unsupported flag type.' };
}

/** Merge DB rows over safe defaults (used when table is empty or not yet migrated). */
export function resolveAdminFlags(dbFlags?: Record<string, unknown> | null): Record<string, boolean | number | string> {
  const out: Record<string, boolean | number | string> = { ...ADMIN_FLAG_DEFAULTS };
  if (!dbFlags || typeof dbFlags !== 'object') return out;
  for (const def of ADMIN_FLAG_DEFINITIONS) {
    if (Object.prototype.hasOwnProperty.call(dbFlags, def.key)) {
      const v = dbFlags[def.key];
      const check = validateAdminFlagValue(def.key, v);
      if (check.ok) out[def.key] = check.value;
    }
  }
  return out;
}
