-- Fix public.send_super_message on the production schema.
-- Recreates the live definition read with pg_get_functiondef on Dec 30, 2026.
-- Only change: both listing_interactions checks read interaction_type (save, inquiry),
-- matching public.get_host_deck_message_prefs. Likes and Super interests come from interest_cards.
-- CREATE OR REPLACE preserves the existing owner and grants; none are changed here.

CREATE OR REPLACE FUNCTION public.send_super_message(p_recipient_user_id uuid DEFAULT NULL::uuid, p_recipient_group_id uuid DEFAULT NULL::uuid, p_listing_id uuid DEFAULT NULL::uuid, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_sender record;
  v_recipient record;
  v_group record;
  v_note text := coalesce(p_note, '');
  v_note_err text;
  v_enabled boolean := true;
  v_charging boolean := false;
  v_week_start timestamptz := date_trunc('week', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
  v_day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
  v_daily_limit integer := 5;
  v_daily_used integer := 0;
  v_already_sent boolean := false;
  v_is_host boolean := false;
  v_host_eligible boolean := false;
  v_plan text;
  v_role text;
  v_weekly_allowance integer := 0;
  v_bal record;
  v_weekly_used integer := 0;
  v_pack_credits integer := 0;
  v_credit_source text := 'free_beta';
  v_can_deliver boolean := true;
  v_sm_id uuid;
  v_sender_display text;
  v_member record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated', 'message', 'Please sign in to send a Super message.');
  END IF;

  SELECT coalesce((f.value = 'true'::jsonb), true) INTO v_enabled
  FROM public.app_feature_flags f WHERE f.key = 'super_message_enabled';
  IF NOT coalesce(v_enabled, true) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'disabled', 'message', 'Super messages are currently unavailable.');
  END IF;

  SELECT coalesce((f.value = 'true'::jsonb), false) INTO v_charging
  FROM public.app_feature_flags f WHERE f.key = 'super_message_charging_enabled';

  SELECT id, role, account_restricted, status, is_deleted, created_at,
         coalesce(nullif(display_name, ''), nullif(first_name, ''), nullif(full_name, ''), 'Someone') AS sname
  INTO v_sender
  FROM public.users WHERE id = v_uid;

  IF NOT FOUND OR coalesce(v_sender.is_deleted, false) OR coalesce(v_sender.account_restricted, false)
     OR coalesce(v_sender.status, 'active') IN ('suspended', 'banned', 'restricted') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sender_restricted', 'message', 'Your account cannot send Super messages right now.');
  END IF;

  -- Exactly one recipient target
  IF (p_recipient_user_id IS NULL AND p_recipient_group_id IS NULL)
     OR (p_recipient_user_id IS NOT NULL AND p_recipient_group_id IS NOT NULL) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_recipient', 'message', 'Choose one recipient.');
  END IF;

  IF p_recipient_user_id IS NOT NULL AND p_recipient_user_id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'self_recipient', 'message', 'You cannot send a Super message to yourself.');
  END IF;

  -- Validate note content server-side
  v_note_err := public._validate_super_message_note(v_note);
  IF v_note_err IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_note', 'message', v_note_err);
  END IF;

  -- New-account rate limit (< 24h old -> 2/day, else 5/day)
  IF v_sender.created_at IS NOT NULL AND v_sender.created_at > (now() - interval '24 hours') THEN
    v_daily_limit := 2;
  END IF;

  -- Daily cap check (5/day ceiling, midnight America/New_York)
  SELECT count(*)::integer INTO v_daily_used
  FROM public.super_messages sm
  WHERE sm.sender_id = v_uid
    AND sm.status IN ('delivered', 'replied', 'ignored')
    AND sm.created_at >= v_day_start;

  IF v_daily_used >= v_daily_limit THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'daily_limit',
      'daily_used', v_daily_used,
      'daily_limit', v_daily_limit,
      'daily_remaining', 0,
      'message', '0 of ' || v_daily_limit || ' left today'
    );
  END IF;

  -- One Super per recipient until they reply (ignored stays silent and still blocks resend)
  SELECT EXISTS (
    SELECT 1 FROM public.super_messages sm
    WHERE sm.sender_id = v_uid
      AND sm.status IN ('delivered', 'ignored')
      AND (
        (p_recipient_user_id IS NOT NULL AND sm.recipient_user_id = p_recipient_user_id)
        OR (p_recipient_group_id IS NOT NULL AND sm.recipient_group_id = p_recipient_group_id)
      )
  ) INTO v_already_sent;

  IF v_already_sent THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_sent', 'message', 'Super sent. Waiting for a reply.');
  END IF;

  -- Host rules: must attach an owned listing AND recipient must be eligible
  v_is_host := coalesce(v_sender.role, 'renter') IN ('host', 'agent', 'company', 'landlord');
  IF v_is_host THEN
    IF p_listing_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'listing_required', 'message', 'Choose a listing to include with your Super message.');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = p_listing_id
        AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        AND NOT coalesce(l.is_archived, false)
    ) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_listing', 'message', 'Choose one of your active listings.');
    END IF;

    IF p_recipient_user_id IS NOT NULL THEN
      SELECT (
        EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_user_id AND coalesce(u.open_to_host_messages, false))
        OR EXISTS (
          SELECT 1 FROM public.interest_cards ic
          JOIN public.listings l ON l.id = ic.listing_id
          WHERE ic.sender_id = p_recipient_user_id
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
        OR EXISTS (
          SELECT 1 FROM public.listing_room_interests lri
          JOIN public.listings l ON l.id = lri.listing_id
          WHERE lri.user_id = p_recipient_user_id
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
        OR EXISTS (
          SELECT 1 FROM public.listing_interactions li
          JOIN public.listings l ON l.id = li.listing_id
          WHERE li.user_id = p_recipient_user_id
            AND li.interaction_type IN ('save', 'inquiry')
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
      ) INTO v_host_eligible;
    ELSE
      SELECT (
        EXISTS (SELECT 1 FROM public.groups g WHERE g.id = p_recipient_group_id AND coalesce(g.is_visible_to_hosts, false))
        OR EXISTS (
          SELECT 1 FROM public.group_members gm
          JOIN public.interest_cards ic ON ic.sender_id = gm.user_id
          JOIN public.listings l ON l.id = ic.listing_id
          WHERE gm.group_id = p_recipient_group_id
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
        OR EXISTS (
          SELECT 1 FROM public.group_members gm
          JOIN public.listing_interactions li ON li.user_id = gm.user_id
          JOIN public.listings l ON l.id = li.listing_id
          WHERE gm.group_id = p_recipient_group_id
            AND li.interaction_type IN ('save', 'inquiry')
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
      ) INTO v_host_eligible;
    END IF;

    IF NOT coalesce(v_host_eligible, false) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'not_eligible',
        'message', 'You can only send a Super message to renters or groups who showed interest in your listing or opted in to host messages.'
      );
    END IF;
  END IF;

  -- Check recipient delivery eligibility (opt-out / block / restricted)
  -- Never disclose a block; return the same undelivered/returned-credit result.
  IF p_recipient_user_id IS NOT NULL THEN
    SELECT id, accept_super_messages, account_restricted, status, is_deleted
    INTO v_recipient
    FROM public.users WHERE id = p_recipient_user_id;

    IF NOT FOUND
       OR NOT coalesce(v_recipient.accept_super_messages, true)
       OR coalesce(v_recipient.is_deleted, false)
       OR coalesce(v_recipient.account_restricted, false)
       OR coalesce(v_recipient.status, 'active') IN ('suspended', 'banned', 'restricted')
       OR EXISTS (
         SELECT 1 FROM public.blocked_users bu
         WHERE (bu.blocker_id = p_recipient_user_id AND bu.blocked_id = v_uid)
            OR (bu.blocker_id = v_uid AND bu.blocked_id = p_recipient_user_id)
       ) THEN
      v_can_deliver := false;
    END IF;
  ELSE
    SELECT id, is_archived INTO v_group FROM public.groups WHERE id = p_recipient_group_id;
    IF NOT FOUND OR coalesce(v_group.is_archived, false) THEN
      v_can_deliver := false;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      JOIN public.users u ON u.id = gm.user_id
      WHERE gm.group_id = p_recipient_group_id
        AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
        AND coalesce(u.accept_super_messages, true)
        AND NOT coalesce(u.is_deleted, false)
        AND NOT coalesce(u.account_restricted, false)
        AND NOT EXISTS (
          SELECT 1 FROM public.blocked_users bu
          WHERE (bu.blocker_id = u.id AND bu.blocked_id = v_uid)
             OR (bu.blocker_id = v_uid AND bu.blocked_id = u.id)
        )
    ) THEN
      v_can_deliver := false;
    END IF;
  END IF;

  -- Lock & check credits when charging is enabled
  SELECT a.plan_id, a.user_role, a.weekly_allowance
  INTO v_plan, v_role, v_weekly_allowance
  FROM public._super_message_weekly_allowance(v_uid) a;

  INSERT INTO public.super_message_credit_balances (user_id, pack_credits, weekly_used, weekly_period_start)
  VALUES (v_uid, 0, 0, v_week_start)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_bal
  FROM public.super_message_credit_balances
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_bal.weekly_period_start < v_week_start THEN
    v_weekly_used := 0;
    UPDATE public.super_message_credit_balances
    SET weekly_used = 0, weekly_period_start = v_week_start, updated_at = now()
    WHERE user_id = v_uid;
  ELSE
    v_weekly_used := v_bal.weekly_used;
  END IF;
  v_pack_credits := v_bal.pack_credits;

  IF v_charging THEN
    IF GREATEST(0, v_weekly_allowance - v_weekly_used) > 0 THEN
      v_credit_source := 'weekly';
    ELSIF v_pack_credits > 0 THEN
      v_credit_source := 'pack';
    ELSE
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'out_of_credits',
        'weekly_remaining', 0,
        'pack_credits', 0,
        'total_remaining', 0,
        'message', 'You''re out of Super messages.'
      );
    END IF;
  ELSE
    v_credit_source := 'free_beta';
  END IF;

  -- Undelivered path: record undelivered, return credit (net 0 debit), do not count toward daily cap
  IF NOT v_can_deliver THEN
    INSERT INTO public.super_messages (
      sender_id, recipient_user_id, recipient_group_id, listing_id, note,
      status, credit_source, credit_returned, delivered_at
    ) VALUES (
      v_uid, p_recipient_user_id, p_recipient_group_id, p_listing_id, v_note,
      'undelivered', v_credit_source, true, NULL
    ) RETURNING id INTO v_sm_id;

    IF v_charging THEN
      INSERT INTO public.super_message_credit_ledger (user_id, delta, bucket, reason, super_message_id, provider, idempotency_key)
      VALUES
        (v_uid, -1, v_credit_source, 'send', v_sm_id, 'system', 'sm-send-' || v_sm_id::text),
        (v_uid, 1, v_credit_source, 'return', v_sm_id, 'system', 'sm-return-' || v_sm_id::text);
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'delivered', false,
      'status', 'undelivered',
      'super_message_id', v_sm_id,
      'credit_returned', true,
      'daily_used', v_daily_used,
      'daily_limit', v_daily_limit,
      'daily_remaining', GREATEST(0, v_daily_limit - v_daily_used),
      'weekly_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used),
      'pack_credits', v_pack_credits,
      'total_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used) + v_pack_credits,
      'message', 'Not delivered · 1 Super message returned to your balance'
    );
  END IF;

  -- Delivered path: atomic insert + debit
  INSERT INTO public.super_messages (
    sender_id, recipient_user_id, recipient_group_id, listing_id, note,
    status, credit_source, credit_returned, delivered_at
  ) VALUES (
    v_uid, p_recipient_user_id, p_recipient_group_id, p_listing_id, v_note,
    'delivered', v_credit_source, false, now()
  ) RETURNING id INTO v_sm_id;

  IF v_charging THEN
    IF v_credit_source = 'weekly' THEN
      v_weekly_used := v_weekly_used + 1;
      UPDATE public.super_message_credit_balances
      SET weekly_used = v_weekly_used, updated_at = now()
      WHERE user_id = v_uid;
    ELSE
      v_pack_credits := v_pack_credits - 1;
      UPDATE public.super_message_credit_balances
      SET pack_credits = v_pack_credits, updated_at = now()
      WHERE user_id = v_uid;
    END IF;

    INSERT INTO public.super_message_credit_ledger (user_id, delta, bucket, reason, super_message_id, provider, idempotency_key)
    VALUES (v_uid, -1, v_credit_source, 'send', v_sm_id, 'system', 'sm-send-' || v_sm_id::text);
  END IF;

  v_daily_used := v_daily_used + 1;

  -- Format sender display name (First Name + Last Initial)
  v_sender_display := v_sender.sname;

  -- Notify recipient(s)
  IF p_recipient_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      p_recipient_user_id,
      'super_message',
      'New Super message',
      'Super message from ' || v_sender_display || CASE WHEN right(v_sender_display, 1) = '.' THEN '' ELSE '.' END || ' You can reply, ignore, block or report.',
      jsonb_build_object('super_message_id', v_sm_id, 'sender_id', v_uid, 'listing_id', p_listing_id)
    );
  ELSE
    FOR v_member IN
      SELECT gm.user_id FROM public.group_members gm
      JOIN public.users u ON u.id = gm.user_id
      WHERE gm.group_id = p_recipient_group_id
        AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
        AND coalesce(u.accept_super_messages, true)
    LOOP
      INSERT INTO public.notifications (user_id, type, title, body, data)
      VALUES (
        v_member.user_id,
        'super_message',
        'New Super message',
        'Super message from ' || v_sender_display || CASE WHEN right(v_sender_display, 1) = '.' THEN '' ELSE '.' END || ' You can reply, ignore, block or report.',
        jsonb_build_object('super_message_id', v_sm_id, 'sender_id', v_uid, 'group_id', p_recipient_group_id, 'listing_id', p_listing_id)
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'delivered', true,
    'status', 'delivered',
    'super_message_id', v_sm_id,
    'credit_source', v_credit_source,
    'credit_returned', false,
    'daily_used', v_daily_used,
    'daily_limit', v_daily_limit,
    'daily_remaining', GREATEST(0, v_daily_limit - v_daily_used),
    'weekly_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used),
    'pack_credits', v_pack_credits,
    'total_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used) + v_pack_credits
  );
END;
$function$
;
