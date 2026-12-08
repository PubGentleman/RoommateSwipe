-- Draft 152 (Dec 7 2026): read-only admin summary of swipe outcomes by the compatibility score the swiper saw, per 10-point band.
-- Groundwork for tuning matching weights later from real behavior. No ML, no AI, no new tables.
-- Source: public.interest_cards (roommate deck swipes: action like / pass / super_interest, compatibility_score = the % shown,
-- draft 131/136) and public.matches (status 'matched' = mutual match). Cards tied to a listing (listing_id not null) are excluded.
-- Output: aggregate counts and rates only. No user ids, no names, and no personal or protected traits (never gender, religion).
-- Access: platform admins only (public._admin_gate(false): admin or read-only admin, MFA when enrolled). Read-only.
create or replace function public.admin_score_band_outcomes(p_since timestamptz default null, p_until timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_total jsonb;
begin
  perform public._admin_gate(false);

  with bands as (
    select b as band_start, case when b = 90 then 100 else b + 9 end as band_end from generate_series(0, 90, 10) b
  ),
  cards as (
    select ic.sender_id, ic.recipient_id, ic.action, ic.compatibility_score as score
      from public.interest_cards ic
     where ic.listing_id is null
       and ic.action in ('like', 'pass', 'super_interest')
       and (p_since is null or ic.created_at >= p_since)
       and (p_until is null or ic.created_at < p_until)
  ),
  tagged as (
    select c.*,
           case when c.score is null or c.score < 0 or c.score > 100 then null
                else least(90, (c.score / 10) * 10) end as band_start,
           exists (
             select 1 from public.matches m
              where m.status = 'matched'
                and coalesce(m.is_support_thread, false) = false
                and ((m.user_id_1 = c.sender_id and m.user_id_2 = c.recipient_id)
                  or (m.user_id_1 = c.recipient_id and m.user_id_2 = c.sender_id))
           ) as is_matched
      from cards c
  ),
  agg as (
    select t.band_start,
           count(*) as swipes,
           count(*) filter (where t.action = 'like') as likes,
           count(*) filter (where t.action = 'super_interest') as super_interests,
           count(*) filter (where t.action = 'pass') as passes,
           count(*) filter (where t.action in ('like', 'super_interest') and t.is_matched) as matched_likes,
           count(*) filter (where t.is_matched) as matched_swipes
      from tagged t
     group by t.band_start
  ),
  all_bands as (
    select b.band_start, b.band_end from bands b
    union all
    select null::integer, null::integer
  )
  select jsonb_agg(jsonb_build_object(
           'band', case when ab.band_start is null then 'no_score' else ab.band_start || '-' || ab.band_end end,
           'band_start', ab.band_start,
           'swipes', coalesce(a.swipes, 0),
           'likes', coalesce(a.likes, 0),
           'super_interests', coalesce(a.super_interests, 0),
           'passes', coalesce(a.passes, 0),
           'positive', coalesce(a.likes, 0) + coalesce(a.super_interests, 0),
           'matched_likes', coalesce(a.matched_likes, 0),
           'like_rate', case when coalesce(a.swipes, 0) > 0
                             then round((coalesce(a.likes, 0) + coalesce(a.super_interests, 0))::numeric / a.swipes, 4) end,
           'match_rate_of_likes', case when coalesce(a.likes, 0) + coalesce(a.super_interests, 0) > 0
                             then round(coalesce(a.matched_likes, 0)::numeric / (coalesce(a.likes, 0) + coalesce(a.super_interests, 0)), 4) end
         ) order by ab.band_start nulls last)
    into v_rows
    from all_bands ab
    left join agg a on a.band_start is not distinct from ab.band_start;

  select jsonb_build_object(
           'swipes', coalesce(sum((r ->> 'swipes')::bigint), 0),
           'positive', coalesce(sum((r ->> 'positive')::bigint), 0),
           'passes', coalesce(sum((r ->> 'passes')::bigint), 0),
           'matched_likes', coalesce(sum((r ->> 'matched_likes')::bigint), 0),
           'scored_swipes', coalesce(sum((r ->> 'swipes')::bigint) filter (where r ->> 'band' <> 'no_score'), 0)
         )
    into v_total
    from jsonb_array_elements(v_rows) r;

  return jsonb_build_object(
    'since', p_since,
    'until', p_until,
    'definitions', jsonb_build_object(
      'band', 'compatibility_score the swiper saw, 10-point bands (0-9 ... 80-89, 90-100)',
      'like_rate', '(likes + super_interests) / swipes in the band',
      'match_rate_of_likes', 'likes and super_interests whose pair is a mutual match (matches.status = matched) / (likes + super_interests) in the band',
      'no_score', 'swipes stored without a score (older app versions / cards that showed New)'
    ),
    'totals', v_total,
    'bands', v_rows
  );
end $$;

revoke all on function public.admin_score_band_outcomes(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_score_band_outcomes(timestamptz, timestamptz) to authenticated, service_role;

comment on function public.admin_score_band_outcomes(timestamptz, timestamptz) is
  'Draft 152: admin-only read-only swipe outcomes by shown compatibility score band (like-rate, match-rate per 10-point band). Aggregates only; no personal or protected traits.';
