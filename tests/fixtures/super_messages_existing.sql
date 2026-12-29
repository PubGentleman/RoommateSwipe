
DO $$
DECLARE
  v_r1 uuid := '11111111-1111-1111-1111-111111111111';
  v_r2 uuid := '22222222-2222-2222-2222-222222222222';
  v_r3 uuid := '33333333-3333-3333-3333-333333333333';
  v_r4 uuid := '44444444-4444-4444-4444-444444444444';
  v_r5 uuid := '55555555-5555-5555-5555-555555555555';
  v_r6 uuid := '66666666-6666-6666-6666-666666666666';
  v_r7 uuid := '77777777-7777-7777-7777-777777777777';
  v_host uuid := '88888888-8888-8888-8888-888888888888';
  v_new_acct uuid := '99999999-9999-9999-9999-999999999999';
  v_listing uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_group uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  v_res jsonb;
  v_bal record;
  v_sm_id uuid;
  v_cnt integer;
BEGIN
  INSERT INTO public.users (id, role, first_name, last_name, display_name) VALUES
    (v_r1, 'renter', 'Alex', 'Rivera', 'Alex R.'),
    (v_r2, 'renter', 'Iris', 'Chen', 'Iris C.'),
    (v_r3, 'renter', 'Sam', 'Kim', 'Sam K.'),
    (v_r4, 'renter', 'Maya', 'Patel', 'Maya P.'),
    (v_r5, 'renter', 'Jordan', 'Lee', 'Jordan L.'),
    (v_r6, 'renter', 'Taylor', 'Brooks', 'Taylor B.'),
    (v_r7, 'renter', 'Casey', 'Ng', 'Casey N.'),
    (v_host, 'host', 'Morgan', 'Vance', 'Morgan V.');

  INSERT INTO public.users (id, role, first_name, display_name, created_at)
  VALUES (v_new_acct, 'renter', 'Newbie', 'Newbie T.', now() - interval '1 hour');

  INSERT INTO public.listings (id, host_id, title, rent, neighborhood, photos)
  VALUES (v_listing, v_host, 'Sunny Williamsburg 2BR', 2600, 'Williamsburg', ARRAY['https://example.com/1.jpg']);

  INSERT INTO public.groups (id, name, is_visible_to_hosts) VALUES (v_group, 'Bushwick Pair', true);
  INSERT INTO public.group_members (group_id, user_id, status) VALUES (v_group, v_r2, 'active');

  -- Check feature flag defaults
  SELECT count(*) INTO v_cnt FROM public.get_public_feature_flags() WHERE key = 'super_message_enabled' AND value = true;
  ASSERT v_cnt = 1, 'super_message_enabled should be true';
  SELECT count(*) INTO v_cnt FROM public.get_public_feature_flags() WHERE key = 'super_message_charging_enabled' AND value = false;
  ASSERT v_cnt = 1, 'super_message_charging_enabled should be false';

  -- Check note validation
  PERFORM set_config('request.jwt.claim.sub', v_r1::text, true);
  v_res := public.send_super_message(v_r2, NULL, NULL, 'Check https://evil.com');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'invalid_note', 'Should block URL';

  v_res := public.send_super_message(v_r2, NULL, NULL, 'Email me at test@example.com');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'invalid_note', 'Should block email';

  v_res := public.send_super_message(v_r2, NULL, NULL, 'Call 212-555-0199');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'invalid_note', 'Should block phone';

  v_res := public.send_super_message(v_r2, NULL, NULL, 'No section 8 vouchers accepted');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'invalid_note', 'Should block discriminatory language';

  -- Free-in-beta send without note works!
  v_res := public.send_super_message(v_r2, NULL, NULL, '');
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->>'delivered')::boolean = true, 'Empty note send should succeed: ' || v_res::text;
  v_sm_id := (v_res->>'super_message_id')::uuid;

  -- One per recipient until reply
  v_res := public.send_super_message(v_r2, NULL, NULL, 'Second try');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'already_sent', 'Should block duplicate send before reply';

  -- Recipient replies -> opens normal chat with no mutual like needed
  PERFORM set_config('request.jwt.claim.sub', v_r2::text, true);
  v_res := public.respond_super_message(v_sm_id, 'reply');
  ASSERT (v_res->>'ok')::boolean = true AND v_res->>'match_id' IS NOT NULL, 'Reply should create match';

  -- Test opt-out: r3 turns off Super messages -> undelivered, credit returned, does not count against daily cap
  PERFORM set_config('request.jwt.claim.sub', v_r3::text, true);
  PERFORM public.set_accept_super_messages(false);
  PERFORM set_config('request.jwt.claim.sub', v_r1::text, true);
  v_res := public.send_super_message(v_r3, NULL, NULL, 'Hi Sam!');
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->>'delivered')::boolean = false AND (v_res->>'credit_returned')::boolean = true, 'Opt-out should return credit';
  ASSERT (v_res->>'daily_used')::integer = 1, 'Undelivered should not count against daily cap';

  -- Test 5/day cap (r1 already used 1; send to r4, r5, r6, r7 -> 5 total; then group should hit daily_limit)
  v_res := public.send_super_message(v_r4, NULL, NULL, 'Hi Maya'); ASSERT (v_res->>'ok')::boolean = true;
  v_res := public.send_super_message(v_r5, NULL, NULL, 'Hi Jordan'); ASSERT (v_res->>'ok')::boolean = true;
  v_res := public.send_super_message(v_r6, NULL, NULL, 'Hi Taylor'); ASSERT (v_res->>'ok')::boolean = true;
  v_res := public.send_super_message(v_r7, NULL, NULL, 'Hi Casey'); ASSERT (v_res->>'ok')::boolean = true;
  v_res := public.send_super_message(NULL, v_group, NULL, 'Hi group');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'daily_limit', 'Should hit 5/day cap: ' || v_res::text;

  -- Test silent ignore & report & block
  PERFORM set_config('request.jwt.claim.sub', v_r4::text, true);
  SELECT id INTO v_sm_id FROM public.super_messages WHERE recipient_user_id = v_r4 LIMIT 1;
  v_res := public.respond_super_message(v_sm_id, 'ignore');
  ASSERT (v_res->>'ok')::boolean = true, 'Ignore should succeed';
  -- Sender still sees status = delivered (silent ignore)
  PERFORM set_config('request.jwt.claim.sub', v_r1::text, true);
  SELECT count(*) INTO v_cnt FROM public.list_my_sent_super_messages() WHERE id = v_sm_id AND status = 'delivered';
  ASSERT v_cnt = 1, 'Ignored should be masked as delivered to sender';

  -- Report flows to reports table
  PERFORM set_config('request.jwt.claim.sub', v_r5::text, true);
  SELECT id INTO v_sm_id FROM public.super_messages WHERE recipient_user_id = v_r5 LIMIT 1;
  v_res := public.respond_super_message(v_sm_id, 'report', 'Spam', 'Unwanted solicitation');
  ASSERT (v_res->>'ok')::boolean = true, 'Report should succeed';
  SELECT count(*) INTO v_cnt FROM public.reports WHERE reported_id = v_r1 AND status = 'pending';
  ASSERT v_cnt = 1, 'Report should appear in moderation queue';

  -- Host rules: listing required, eligibility required
  PERFORM set_config('request.jwt.claim.sub', v_host::text, true);
  v_res := public.send_super_message(v_r2, NULL, NULL, 'Check out my place');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'listing_required', 'Host must attach listing';
  v_res := public.send_super_message(v_r2, NULL, v_listing, 'Check out my place');
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'not_eligible', 'Host cannot cold-message non-eligible renter';

  -- Make r2 open_to_host_messages -> host send succeeds!
  UPDATE public.users SET open_to_host_messages = true WHERE id = v_r2;
  v_res := public.send_super_message(v_r2, NULL, v_listing, 'Saw you are looking in Williamsburg!');
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->>'delivered')::boolean = true, 'Host -> eligible renter with listing should succeed';

  -- Host -> eligible group succeeds!
  v_res := public.send_super_message(NULL, v_group, v_listing, 'Great fit for your group');
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->>'delivered')::boolean = true, 'Host -> eligible group should succeed';

  -- New-account rate limit (<24h capped at 2/day)
  PERFORM set_config('request.jwt.claim.sub', v_new_acct::text, true);
  SELECT * INTO v_bal FROM public.get_my_super_message_balance();
  ASSERT v_bal.daily_limit = 2, 'New account daily limit should be 2';

  -- Charging ON tests: Business host gets 15/week, weekly spent before pack, idempotent pack grant
  UPDATE public.app_feature_flags SET value = 'true'::jsonb WHERE key = 'super_message_charging_enabled';
  UPDATE public.users SET host_plan = 'business' WHERE id = v_host;
  PERFORM set_config('request.jwt.claim.sub', v_host::text, true);
  SELECT * INTO v_bal FROM public.get_my_super_message_balance();
  ASSERT v_bal.weekly_allowance = 15, 'Business host should get 15/week, got ' || v_bal.weekly_allowance;

  -- Idempotent pack grant
  v_res := public.grant_super_message_pack_credits(v_host, 'super_message_3', 3, 299, 'stripe', 'cs_test_123');
  ASSERT (v_res->>'pack_credits')::integer = 3 AND (v_res->>'duplicate')::boolean = false;
  v_res := public.grant_super_message_pack_credits(v_host, 'super_message_3', 3, 299, 'stripe', 'cs_test_123');
  ASSERT (v_res->>'pack_credits')::integer = 3 AND (v_res->>'duplicate')::boolean = true, 'Duplicate grant must be idempotent';

  -- Weekly credit spent before pack credit
  UPDATE public.users SET open_to_host_messages = true WHERE id = v_r4;
  v_res := public.send_super_message(v_r4, NULL, v_listing, 'Interested?');
  ASSERT (v_res->>'ok')::boolean = true AND v_res->>'credit_source' = 'weekly' AND (v_res->>'weekly_remaining')::integer = 14 AND (v_res->>'pack_credits')::integer = 3, 'Should spend weekly before pack';

  RAISE NOTICE 'ALL LOCAL POSTGRES TESTS PASSED!';
END $$;
