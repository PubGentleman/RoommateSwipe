/**
 * notify-host-match-alerts — cron (e.g. hourly). FILE ONLY: not deployed, no schedule created. Matching gaps item 8 (Dec 15 2026).
 * Behind HOST_MATCH_ALERTS_ENABLED (default false; env HOST_MATCH_ALERTS_ENABLED=true turns it on). Needs draft 193.
 *
 * For each active listing: renters who signed up or updated their profile since the listing's last digest (first run: last 24 h)
 * and score >= 80 on the shared host-side fit (move-in closeness, budget incl. "No limit", lease terms, pets as a hard rule,
 * ideal-renter preferences, area). One digest per listing per day: push + in-app notification row via notifyUser
 * (pattern: notify-new-matches). Count + listing title only. Hosts can turn it off with
 * users.notification_preferences.hostMatchAlerts = false (or matches = false).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { notifyUser } from '../_shared/pushNotifications.ts';
import { verifyCronAuth, jsonResponse, errorResponse } from '../_shared/pi-utils.ts';
import { excludeRestricted, restrictedIdSet } from '../_shared/restricted.ts';
import { HOST_MATCH_ALERTS_ENABLED, flagFromEnv } from '../_shared/matchingGapsFlags.ts';
import { pickHighMatchRenters, hostDigestCopy, hostDigestDue, digestDate, hostAlertsWanted } from '../_shared/matching/hostAlerts.ts';

// Allow-listed renter columns: stated needs + lifestyle + public pet answers. Never age, gender, allergy, photos, names.
const RENTER_COLUMNS = 'user_id, updated_at, move_in_date, budget_max, budget_per_person_max, budget_no_limit, lease_duration, lease_flexible, ' +
  'has_pets, pet_kinds, pets_okay, pets, pet_type, preferred_neighborhoods, noise_tolerance, work_location, wfh_days, home_during_day, ' +
  'smoking, guests, guest_policy, cleanliness, sleep_schedule, apartment_search_type, listing_type_preference';
const LISTING_COLUMNS = 'id, host_id, title, rent, price, room_type, listing_type, available_date, lease_term, lease_terms_offered, pet_policy, ' +
  'home_pet_kinds, amenities, neighborhood, host_lives_in, ideal_renter_prefs';

Deno.serve(async (req) => {
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);
  // Dec 23 2026 (Errol approved via CTO): HOST_MATCH_ALERTS_ENABLED enabled for this function; rollback: redeploy v1 backup in /workspace/flag-rollout-1223/notify-host-match-alerts-v1
  if (!(true || flagFromEnv(Deno.env.get('HOST_MATCH_ALERTS_ENABLED'), HOST_MATCH_ALERTS_ENABLED))) return jsonResponse({ skipped: 'HOST_MATCH_ALERTS_ENABLED is off' });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const now = new Date();
  const today = digestDate(now);

  const { data: listings, error: lErr } = await supabase.from('listings').select(LISTING_COLUMNS)
    .eq('is_active', true).or('is_paused.is.null,is_paused.eq.false').or('is_rented.is.null,is_rented.eq.false')
    .or('is_archived.is.null,is_archived.eq.false').limit(500);
  if (lErr) return errorResponse(lErr.message, 500);
  if (!listings?.length) return jsonResponse({ checked: 0, sent: 0 });

  const pausedHosts = await restrictedIdSet(supabase, listings.map((l: any) => l.host_id));
  const ids = listings.map((l: any) => l.id);
  const [{ data: lastDigests }, { data: seenRows }, { data: hostRows }] = await Promise.all([
    supabase.from('host_match_alert_digests').select('listing_id, sent_at').in('listing_id', ids).order('sent_at', { ascending: false }),
    supabase.from('host_match_alert_seen').select('listing_id, renter_id').in('listing_id', ids),
    supabase.from('users').select('id, notification_preferences').in('id', [...new Set(listings.map((l: any) => l.host_id))]),
  ]);
  const lastByListing = new Map<string, string>();
  for (const d of lastDigests ?? []) if (!lastByListing.has(d.listing_id)) lastByListing.set(d.listing_id, d.sent_at);
  const seenByListing = new Map<string, Set<string>>();
  for (const s of seenRows ?? []) { if (!seenByListing.has(s.listing_id)) seenByListing.set(s.listing_id, new Set()); seenByListing.get(s.listing_id)!.add(s.renter_id); }
  const prefsByHost = new Map<string, any>((hostRows ?? []).map((u: any) => [u.id, u.notification_preferences ?? {}]));

  // Renters who joined or updated in the widest window we need (oldest due digest, at most 7 days back).
  const oldest = new Date(now.getTime() - 7 * 86400_000).toISOString();
  const { data: renterUsers } = await excludeRestricted(supabase.from('users').select('id, created_at')
    .eq('role', 'renter').eq('onboarding_step', 'complete').limit(2000));
  const renterIds = new Set((renterUsers ?? []).map((u: any) => u.id));
  const { data: changed } = await supabase.from('profiles').select(RENTER_COLUMNS).gte('updated_at', oldest).order('updated_at', { ascending: false }).limit(1000);
  const createdAt = new Map<string, string>((renterUsers ?? []).map((u: any) => [u.id, u.created_at]));
  const pool = ((changed ?? []) as any[]).filter((p: any) => renterIds.has(p.user_id));

  let sent = 0, checked = 0;
  for (const l of listings as any[]) {
    if (pausedHosts.has(l.host_id)) continue;
    const prefs = prefsByHost.get(l.host_id) ?? {};
    if (!hostAlertsWanted(prefs)) continue;
    const last = lastByListing.get(l.id) ?? null;
    if (!hostDigestDue(last, now)) continue;
    checked++;
    const since = last ?? new Date(now.getTime() - 24 * 3600_000).toISOString();
    const fresh = pool.filter((p: any) => (p.updated_at && p.updated_at >= since) || (createdAt.get(p.user_id) ?? '') >= since);
    const picks = pickHighMatchRenters(l, fresh, { alreadyAlerted: seenByListing.get(l.id), today });
    if (!picks.length) continue;

    // One digest per listing per day: the primary key (listing_id, digest_date) makes a second insert fail, so we only notify
    // after winning the insert (safe if two cron runs overlap).
    const { error: dErr } = await supabase.from('host_match_alert_digests').insert({
      listing_id: l.id, host_id: l.host_id, digest_date: today, renter_count: picks.length, sent_at: now.toISOString(),
    });
    if (dErr) continue;
    await supabase.from('host_match_alert_seen').upsert(picks.map((p) => ({ listing_id: l.id, renter_id: p.id, score: p.score, first_alerted_at: now.toISOString() })), { onConflict: 'listing_id,renter_id', ignoreDuplicates: true });
    const copy = hostDigestCopy(picks.length, l.title);
    await notifyUser(supabase, l.host_id, {
      type: 'host_high_match',
      title: copy.title,
      body: copy.body,
      data: { type: 'host_high_match', screen: 'BrowseRenters', listingId: l.id, count: picks.length }, // type: App.tsx push-tap routing
    });
    sent++;
  }
  return jsonResponse({ listings: listings.length, checked, sent });
});
