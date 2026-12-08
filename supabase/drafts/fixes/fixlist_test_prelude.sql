-- shared fixtures for the fixlist always-aborting tests (inlined with \i). Throwaway users live only inside the aborted transaction.
CREATE TEMP TABLE _t (n serial, ok boolean, what text) ON COMMIT DROP;
CREATE TEMP TABLE _ids (k text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT ALL ON _t, _ids TO anon, authenticated, service_role;
GRANT USAGE ON SEQUENCE _t_n_seq TO anon, authenticated, service_role;
INSERT INTO _ids VALUES ('a', gen_random_uuid()), ('b', gen_random_uuid()), ('c', gen_random_uuid()), ('d', gen_random_uuid()), ('h', gen_random_uuid());
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT id, 'zzfix-' || k || '-' || left(id::text, 8) || '@example.invalid',
       json_build_object('full_name', 'Fix ' || upper(k), 'first_name', 'Fix', 'last_name', upper(k), 'birthday', '1990-01-01',
                         'role', CASE WHEN k = 'h' THEN 'host' ELSE 'renter' END)::jsonb
  FROM _ids;
CREATE OR REPLACE FUNCTION pg_temp.uid(p text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM _ids WHERE k = p $$;
CREATE OR REPLACE FUNCTION pg_temp.ok(p_ok boolean, p_what text) RETURNS void LANGUAGE sql AS $$ INSERT INTO _t(ok, what) VALUES (coalesce(p_ok, false), p_what) $$;
-- act as a signed-in user: SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;   back to setup: RESET ROLE;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM _ids WHERE k = p), 'role', 'authenticated')::text, true);
  SELECT set_config('request.jwt.claim.sub', (SELECT id FROM _ids WHERE k = p)::text, true);
$$;
-- back to setup (no signed-in user): RESET ROLE; SELECT pg_temp.as_setup();
CREATE OR REPLACE FUNCTION pg_temp.as_setup() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '', true); SELECT set_config('request.jwt.claim.sub', '', true);
$$;
