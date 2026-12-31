\set ON_ERROR_STOP 1
-- users
insert into users(id, first_name) values
 ('00000000-0000-0000-0000-00000000000a','Ann'),
 ('00000000-0000-0000-0000-00000000000b','Ben'),
 ('00000000-0000-0000-0000-00000000000c','Cy'),
 ('00000000-0000-0000-0000-00000000000d','Di'),
 ('00000000-0000-0000-0000-00000000000e','Ed');
insert into matches values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
insert into push_tokens(user_id, token, platform) values
 ('00000000-0000-0000-0000-00000000000a','ExponentPushToken[a]','ios'),
 ('00000000-0000-0000-0000-00000000000b','ExponentPushToken[b]','ios'),
 ('00000000-0000-0000-0000-00000000000c','ExponentPushToken[c]','ios'),
 ('00000000-0000-0000-0000-00000000000d','ExponentPushToken[d]','ios');

-- 1. no bearer available (vault empty, gateway_jwt null): insert works, nothing queued
insert into messages(match_id, sender_id, content) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','hello');
select 'no_bearer_calls', count(*) from net.calls;

-- 2. gateway jwt set: one call with webhook payload and secret header
update private.message_push_config set gateway_jwt = 'public-anon-jwt';
insert into messages(match_id, sender_id, content) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','hello again');
select 'queued', count(*) from net.calls;
select 'payload', body->>'type', body->>'table', body->'record'->>'match_id', body->'record'->>'sender_id', body->'record'->>'content',
       headers->>'Authorization' = 'Bearer public-anon-jwt' as bearer_ok,
       headers->>'x-webhook-secret' = (select hook_secret from private.message_push_config) as secret_ok,
       length(headers->>'x-webhook-secret') as secret_len
from net.calls;

-- 3. group message queued with group_id
insert into groups values ('20000000-0000-0000-0000-000000000001','Roomie crew',null,null,null,'roommate');
insert into group_messages(group_id, sender_id, content) values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','hi all');
select 'group_payload', body->>'table', body->'record'->>'group_id', body->'record' ? 'match_id' as has_match from net.calls order by id desc limit 1;

-- 4. pg_net failure never fails the insert
set test.net_fail = 'on';
insert into messages(match_id, sender_id, content) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','still saved');
reset test.net_fail;
select 'insert_survived_net_failure', count(*) from messages where content = 'still saved';

-- 5. disabled: nothing queued
update private.message_push_config set enabled = false;
insert into messages(match_id, sender_id, content) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','off');
select 'calls_after_disable', count(*) from net.calls;
update private.message_push_config set enabled = true;

-- 6. vault service_role_key preferred when present
insert into vault.decrypted_secrets(name, decrypted_secret) values ('service_role_key', 'vault-sr');
insert into messages(match_id, sender_id, content) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','vault');
select 'vault_bearer', headers->>'Authorization' from net.calls order by id desc limit 1;
delete from vault.decrypted_secrets;

-- 7. hook secret check
select 'secret_match', public.message_push_hook_secret_matches((select hook_secret from private.message_push_config));
select 'secret_wrong', public.message_push_hook_secret_matches('nope');
select 'secret_privs', has_function_privilege('anon', 'public.message_push_hook_secret_matches(text)', 'execute') anon,
       has_function_privilege('authenticated', 'public.message_push_hook_secret_matches(text)', 'execute') auth,
       has_function_privilege('service_role', 'public.message_push_hook_secret_matches(text)', 'execute') sr,
       has_function_privilege('authenticated', 'public.message_push_claim_recipients(text,uuid,uuid,uuid[])', 'execute') auth_claim,
       has_table_privilege('authenticated', 'private.message_push_config', 'select') auth_cfg;

-- 8. claim: 1:1 recipient, sender excluded, throttle
select 'claim_dm_first', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a']::uuid[]);
select 'claim_dm_burst', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
update private.message_push_throttle set last_sent_at = now() - interval '61 seconds';
select 'claim_dm_after_60s', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
-- not a member of the match
select 'claim_dm_stranger', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000c']::uuid[]);

-- 9. block
insert into blocked_users(blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a');
delete from private.message_push_throttle;
select 'claim_dm_blocked', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
delete from blocked_users;

-- 10. preference off
update users set notification_preferences = '{"messages": false}' where id = '00000000-0000-0000-0000-00000000000b';
select 'claim_dm_pref_off', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
update users set notification_preferences = '{}' where id = '00000000-0000-0000-0000-00000000000b';

-- 11. restricted
update users set account_restricted = true where id = '00000000-0000-0000-0000-00000000000b';
select 'claim_dm_restricted', public.message_push_claim_recipients('match','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
update users set account_restricted = false where id = '00000000-0000-0000-0000-00000000000b';

-- 12. group: sender excluded, muted excluded, inactive excluded, no token excluded
insert into group_members(group_id, user_id, status, muted) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','active',false),
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','active',false),
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c','active',true),
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000d','left',false),
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000e','active',false);
delete from private.message_push_throttle;
select 'claim_group', public.message_push_claim_recipients('group','20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a',
  array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000d','00000000-0000-0000-0000-00000000000e']::uuid[]);
