/**
 * notify-new-matches — cron (e.g. hourly). FILE ONLY: not deployed, no schedule created.
 * For each user with deck_new_match_alerts.enabled, look at renters who joined/updated since
 * the last notification, keep only those who pass the user's hard filters and the deck
 * threshold, exclude blocked/reported/already-swiped people, and send at most one push per
 * 24 h with a count only (no names, no attributes).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { notifyUser } from '../_shared/pushNotifications.ts';
import { verifyCronAuth, jsonResponse, errorResponse } from '../_shared/pi-utils.ts';
import { fromDbRow, newFitsForAlert, alertDue } from '../_shared/matching/index.ts';
import { excludeRestricted, isRestrictedUser } from '../_shared/restricted.ts';
import { HOST_ROOMMATE_PROFILE_ENABLED } from '../_shared/featureFlags.ts';
import { applyRoommateCandidateRoles, hostRoommateServerEnabled } from '../_shared/hostRoommate.ts';
// Renters plus hosts who turned on "Show my roommate profile" (draft 191). Deploy only after draft 191 is applied.
const HOST_RM_ON = hostRoommateServerEnabled(HOST_ROOMMATE_PROFILE_ENABLED, (globalThis as any).Deno?.env?.get('HOST_ROOMMATE_PROFILE_ENABLED'));

const PROFILE_COLUMNS = 'user_id, budget_min, budget_max, budget, move_in_date, preferred_neighborhoods, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, pet_type, dealbreakers, work_hours, wfh_days, home_during_day, drinking, drugs_in_home, interests, personality_answers, preferences, has_pets, pet_kinds, pets_okay, pet_allergy, has_service_animal';
// ^ Pets bug fix (Dec 15 2026): the draft-170 pet fields were not selected, so "new people who fit" could include a hard pet conflict.

Deno.serve(async (req) => {
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const now = new Date();

  const { data: alerts } = await supabase.from('deck_new_match_alerts').select('*').eq('enabled', true).limit(500);
  let sent = 0;
  for (const a of alerts ?? []) {
    if (!alertDue(a.last_notified_at, now)) continue;
    const since = a.last_notified_at ?? new Date(now.getTime() - 7 * 86400_000).toISOString();

    const [{ data: me }, { data: myProfile }] = await Promise.all([
      supabase.from('users').select('id, city').eq('id', a.user_id).single(),
      supabase.from('profiles').select(PROFILE_COLUMNS).eq('user_id', a.user_id).single(),
    ]);
    if (!me || await isRestrictedUser(supabase, a.user_id)) continue;   // a paused account gets no alerts (residual 3)
    const city = a.city ?? me.city;

    let q = excludeRestricted(applyRoommateCandidateRoles(supabase.from('users').select('id, city, role'), HOST_RM_ON).gte('created_at', since).neq('id', a.user_id).limit(300));   // paused people are never 'new people who fit'
    if (city) q = q.eq('city', city);
    const { data: newUsers } = await q;
    if (!newUsers?.length) continue;
    const ids = newUsers.map((u: any) => u.id);
    const { data: profs } = await supabase.from('profiles').select(PROFILE_COLUMNS).in('user_id', ids);
    const profById = new Map((profs ?? []).map((p: any) => [p.user_id, p]));

    const [blocks, reports, swipes, matches] = await Promise.all([
      supabase.from('blocked_users').select('blocker_id, blocked_id').or(`blocker_id.eq.${a.user_id},blocked_id.eq.${a.user_id}`),
      supabase.from('reports').select('reported_id').eq('reporter_id', a.user_id).eq('reported_type', 'user'),
      supabase.from('interest_cards').select('recipient_id').eq('sender_id', a.user_id),
      supabase.from('matches').select('user_id_1, user_id_2').or(`user_id_1.eq.${a.user_id},user_id_2.eq.${a.user_id}`),
    ]);
    const exclude = new Set<string>();
    for (const b of blocks.data ?? []) exclude.add(b.blocker_id === a.user_id ? b.blocked_id : b.blocker_id);
    for (const r of reports.data ?? []) exclude.add(r.reported_id);
    for (const s of swipes.data ?? []) exclude.add(s.recipient_id); // likes AND passes (interest_cards.action)
    for (const m of matches.data ?? []) exclude.add(m.user_id_1 === a.user_id ? m.user_id_2 : m.user_id_1);

    const viewer = fromDbRow(me, myProfile ?? {});
    const candidates = newUsers.map((u: any) => fromDbRow(u, profById.get(u.id) ?? {}));
    const fits = newFitsForAlert(viewer, candidates, { filters: a.filters ?? {}, excludeIds: exclude, minScore: a.min_score });
    if (!fits.length) continue;

    await notifyUser(supabase, a.user_id, {
      type: 'new_matches',
      title: 'New people who fit',
      body: fits.length === 1 ? '1 new person who fits your filters just joined.' : `${fits.length} new people who fit your filters just joined.`,
      data: { screen: 'Roommates', count: fits.length },
    });
    await supabase.from('deck_new_match_alerts').update({ last_notified_at: now.toISOString() }).eq('user_id', a.user_id);
    sent++;
  }
  return jsonResponse({ checked: alerts?.length ?? 0, sent });
});
