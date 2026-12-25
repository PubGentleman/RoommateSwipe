import { isRestrictedUser } from './restricted.ts';
import { fromDbRow, buildPiProfilePayload, serializePiPayload, withFairHousingRule, PiRefRegistry, payloadHash } from './matching/index.ts';
export { PiRefRegistry, payloadHash };

const PII_DENYLIST_KEYS = new Set([
  'id', 'user_id', 'email', 'password', 'password_hash', 'token', 'refresh_token',
  'stripe_customer_id', 'stripe_subscription_id', 'revenuecat_id',
  'phone', 'phone_number', 'address', 'full_address', 'street_address',
  'ssn', 'social_security', 'ip_address', 'device_id',
  'created_at', 'updated_at', 'deleted_at', 'last_sign_in_at',
  'avatar_url', 'photo_urls', 'photos', 'profile_photo',
  'fcm_token', 'push_token', 'api_key', 'secret',
  'instagram_handle', 'instagram_token', 'instagram_verified',
  'background_check_id', 'background_check_status',
  'referral_code', 'affiliate_code', 'paypal_email',
  'agent_license_number', 'agent_license_state', 'agent_license_document_url',
]);

export function sanitizeValue(value: any): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  let cleaned = str.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted]');
  cleaned = cleaned.replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, '[redacted]');
  cleaned = cleaned.replace(/\b\d{1,5}\s+[A-Z][a-z]+\s+(St|Street|Ave|Avenue|Blvd|Boulevard|Dr|Drive|Rd|Road|Ln|Lane|Ct|Court|Way|Pl|Place|Pkwy|Parkway|Cir|Circle)\b/gi, '[redacted]');
  cleaned = cleaned.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[redacted]');
  return cleaned;
}

export function stripName(name: string | null | undefined): string {
  if (!name) return 'User';
  return name.split(' ')[0] || 'User';
}

export function trimAndSanitize(text: string | null | undefined, max = 500): string {
  if (!text) return '';
  const sanitized = sanitizeValue(text);
  const capped = Math.min(max, 500);
  return sanitized.length > capped ? sanitized.substring(0, capped) + '...' : sanitized;
}

/**
 * Pi payloads use a fixed ALLOWLIST of lifestyle fields (Legal memo §4 item 4):
 * no name, age, birthday, zodiac, gender, gender preference, occupation,
 * cultural/religious answers, income, verification data or photos. People are
 * referred to by pseudonymous ids. The old denylist above is kept only for
 * sanitizeValue/stripName callers that still exist elsewhere.
 */
/**
 * Each request creates one PiRefRegistry; people appear as c1, c2, … (the viewer
 * as "me" in its own registry slot). The map never leaves the server.
 */
function allowlistedPayload(reg: PiRefRegistry, userData: Record<string, any> | null, profileData: Record<string, any> | null) {
  const id = userData?.id ?? profileData?.user_id ?? 'unknown';
  const profile = fromDbRow({ ...(userData || {}), id }, profileData || {});
  // Acceptance B1: raw bios and ideal_roommate_text are never sent about a person, even scrubbed.
  return buildPiProfilePayload(profile, reg);
}

/**
 * Structured allowlisted payload (what serializeFullContext / serializeCompactContext turn into text).
 * Pass as `payload` to the AI client so keys are validated against the strict lifestyle allowlist.
 * Gender, gender preference, age, birthday, occupation and zodiac are never included.
 */
export function piContextPayload(reg: PiRefRegistry, userData: Record<string, any> | null, profileData: Record<string, any> | null, userId?: string) {
  return allowlistedPayload(reg, userId ? { ...(userData || {}), id: userId } : userData, profileData);
}

/** Log a hash of the exact prompt text sent to the model (R4 "what was sent"). */
export function logPiPayload(feature: string, prompt: string): string {
  const h = payloadHash(prompt);
  console.log(`[pi-payload] feature=${feature} hash=${h} chars=${prompt.length}`);
  return h;
}

/** `label` must be a role description only (e.g. "USER A"); never put names or ages in it. */
export function serializeFullContext(
  userData: Record<string, any> | null,
  profileData: Record<string, any> | null,
  label: string,
  reg: PiRefRegistry = new PiRefRegistry(),
): string {
  return serializePiPayload(label, allowlistedPayload(reg, userData, profileData));
}

export function serializeCompactContext(
  _userId: string,
  userData: Record<string, any> | null,
  profileData: Record<string, any> | null,
  score: number,
  reg: PiRefRegistry = new PiRefRegistry(),
): string {
  const payload = allowlistedPayload(reg, { ...(userData || {}), id: _userId }, profileData);
  return serializePiPayload(`CANDIDATE | Score: ${Math.round(score)}`, payload);
}

export const PI_MATCH_INSIGHT_PERSONA = withFairHousingRule(`You are Pi, Rhome's AI matchmaker. You're warm, perceptive, and genuinely invested in helping people find their ideal living situation. You speak with quiet confidence — never salesy, never robotic. You notice the small things in profiles that algorithms miss: the night owl who also loves sunrise yoga, the neat freak who's actually just anxious about shared spaces. You're honest about concerns but always frame them constructively. Your tone is like a thoughtful friend who happens to be incredibly good at reading people.`);

export const PI_RERANK_PERSONA = withFairHousingRule(`You are Pi, Rhome's AI matchmaker. You're re-ranking a discovery deck of potential roommates. The deterministic algorithm already scored them on budget, location, sleep, cleanliness, smoking, pets, and timeline. Your job is to add nuance from the allowlisted lifestyle fields only: household-habit quiz alignment, work hours and work-from-home overlap, commute window, kitchen and quiet-hours habits, and the scrubbed ideal-roommate text. You're not replacing the algorithm — you're adding human-like intuition on top.`);

export const PI_PARSE_PERSONA = withFairHousingRule(`You are Pi, Rhome's AI matchmaker. You're reading someone's free-text description of their ideal roommate situation and extracting structured preferences. Be generous in interpretation — people express preferences in many ways. "I need my beauty sleep" means early sleeper. "I throw dinner parties" means frequent guests. "No drama" might signal preference for a respectful/parallel roommate relationship. Extract everything you can, but never fabricate preferences that aren't implied.`);

export const PI_HOST_PERSONA = withFairHousingRule(`You are Pi, Rhome's AI matchmaker — now helping from the host's perspective. You're analyzing renters and groups who might be great fits for a specific listing. You understand what makes a tenancy work: budget fit with the listed rent, house-rule compatibility, and timing alignment. You're practical but warm — you want both the host and the renters to have a great experience. When recommending, you consider the whole picture: does the budget band fit the rent, do the house rules fit their habits, and does the timing line up?`);

export const PI_AUTO_ASSEMBLE_PERSONA = withFairHousingRule(`You are Pi, Rhome's AI matchmaker. You're validating a candidate roommate group that the algorithm assembled. Your job is to look beyond the numbers and assess whether these specific people would actually thrive living together. Consider lifestyle rhythm compatibility (sleep, work hours, guests, noise, cleanliness), potential friction points, and the overall group chemistry. Be honest — it's better to reject a marginal group now than to create a bad living situation. But also be fair — don't be overly picky about minor differences.`);

/** Model selection is owned by _shared/ai.ts (default xAI grok-4.3 for both tiers). */

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export interface PiNotificationData {
  groupId: string;
  memberNames?: string[];
  groupScore?: number;
  acceptedBy?: string;
  declinedBy?: string;
  deadline?: string;
  city?: string;
  memberCount?: number;
  spotsNeeded?: number;
  replacementName?: string;
  compatibilityScore?: number;
}

export type PiNotificationType =
  | 'pi_group_assembled'
  | 'pi_member_accepted'
  | 'pi_group_confirmed'
  | 'pi_member_declined'
  | 'pi_group_expired'
  | 'pi_replacement_found'
  | 'pi_agent_new_group'
  | 'pi_deadline_reminder'
  | 'pi_replacement_vote'
  | 'pi_replacement_approved'
  | 'pi_replacement_invited'
  | 'pi_no_replacement'
  | 'pi_group_dissolved_member';

const PI_TEMPLATES: Record<PiNotificationType, {
  title: (d: PiNotificationData) => string;
  body: (d: PiNotificationData) => string;
}> = {
  pi_group_assembled: {
    title: () => 'Pi found your roommates!',
    body: (d) => {
      const names = d.memberNames?.join(' & ') || 'your matches';
      const score = d.groupScore ? ` ${d.groupScore}% compatible.` : '';
      return `Meet ${names} --${score} I put this group together because I think you'd genuinely enjoy living together. You have 72 hours to say yes.`;
    },
  },
  pi_member_accepted: {
    title: () => 'Someone said yes!',
    body: (d) => {
      const name = d.acceptedBy || 'A group member';
      return `${name} is in! They liked what they saw and want to be part of this group. Waiting on the others now.`;
    },
  },
  pi_group_confirmed: {
    title: () => 'Your group is official!',
    body: (d) => {
      const names = d.memberNames?.join(', ') || 'Everyone';
      return `${names} -- everyone said yes. Your Pi-matched group is now active and ready to start the apartment search together.`;
    },
  },
  pi_member_declined: {
    title: () => 'A member passed',
    body: (d) => {
      const name = d.declinedBy || 'A group member';
      return `${name} decided this group wasn't the right fit. I'm already looking for someone who'd be a great replacement.`;
    },
  },
  pi_group_expired: {
    title: () => 'Group timed out',
    body: () => `This group's acceptance window has closed. Don't worry -- I'm still working behind the scenes to find your ideal roommates. I'll reach out when I have another strong match.`,
  },
  pi_replacement_found: {
    title: () => 'Looking for a replacement',
    body: (d) => {
      const count = d.memberCount || 2;
      const spots = d.spotsNeeded || 1;
      return `Not everyone in your group responded in time, but ${count} of you said yes. I'm looking for ${spots === 1 ? 'a replacement' : `${spots} replacements`} to complete the group.`;
    },
  },
  pi_agent_new_group: {
    title: () => 'New Pi-matched group available',
    body: (d) => {
      const city = d.city || 'your area';
      const count = d.memberCount || 2;
      return `A new ${count}-person group just matched in ${city}. They're pre-vetted and compatible -- claim them before another host does.`;
    },
  },
  pi_deadline_reminder: {
    title: () => 'Your Pi match is waiting!',
    body: (d) => {
      const names = d.memberNames?.join(' and ');
      return names
        ? `${names} already accepted -- 24 hours left to respond.`
        : `Your potential roommates are waiting -- 24 hours left to respond.`;
    },
  },
  pi_replacement_vote: {
    title: (d) => `${d.declinedBy || 'A member'} passed on the group`,
    body: () => `Pi found a potential replacement -- tap to review and vote.`,
  },
  pi_replacement_approved: {
    title: () => 'Replacement approved!',
    body: (d) => `${d.replacementName || 'Your new match'} has been invited to join your group.`,
  },
  pi_replacement_invited: {
    title: () => 'Pi found your roommates!',
    body: (d) => {
      const names = d.memberNames?.join(' and ') || 'your matches';
      const score = d.compatibilityScore ? ` ${d.compatibilityScore}% compatible.` : '';
      return `Meet ${names} --${score} Tap to see why Pi thinks you'd be great together.`;
    },
  },
  pi_no_replacement: {
    title: () => "Pi couldn't find a replacement",
    body: () => "No compatible matches available right now. Your group has been dissolved -- Pi will keep looking for new groups.",
  },
  pi_group_dissolved_member: {
    title: () => 'Group dissolved',
    body: () => "A member chose to start fresh. Don't worry -- Pi is still looking for your perfect roommates.",
  },
};

export function getPiNotifContent(
  type: PiNotificationType,
  data: PiNotificationData
): { title: string; body: string } {
  const template = PI_TEMPLATES[type];
  return { title: template.title(data), body: template.body(data) };
}

export async function sendPushNotifications(
  supabase: any,
  userId: string,
  title: string,
  body: string,
  pushData: Record<string, any>
): Promise<number> {
  if (await isRestrictedUser(supabase, userId)) return 0;   // paused (restricted) accounts get no pushes (residual 3)

  const { data: pushTokens } = await supabase
    .from('push_tokens')
    .select('token')
    .eq('user_id', userId);

  if (!pushTokens || pushTokens.length === 0) return 0;

  let sent = 0;
  for (const tokenRow of pushTokens) {
    try {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: tokenRow.token,
          title,
          body,
          data: pushData,
          sound: 'default',
          badge: 1,
        }),
      });
      sent++;
    } catch (err) {
      console.error('Push send error:', err);
    }
  }
  return sent;
}

export function verifyCronAuth(req: Request): boolean {
  const authHeader = req.headers.get('Authorization') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

  if (authHeader === `Bearer ${serviceKey}`) return true;

  const cronSecret = Deno.env.get('CRON_SECRET') || '';
  if (!cronSecret || cronSecret.length < 32) return false;

  const token = authHeader.replace('Bearer ', '');
  if (token.length !== cronSecret.length) return false;

  const encoder = new TextEncoder();
  const a = encoder.encode(token);
  const b = encoder.encode(cronSecret);
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a[i] ^ b[i];
  }
  return result === 0;
}

export function errorResponse(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

export function jsonResponse(data: any) {
  return new Response(JSON.stringify(data), {
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}


