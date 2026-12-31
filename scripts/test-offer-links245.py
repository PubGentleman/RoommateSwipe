#!/usr/bin/env python3
"""Local-only PostgreSQL test for CTO-245 offer links. Never connects to production."""
import json, os, pathlib, subprocess, tempfile, concurrent.futures

W = pathlib.Path(__file__).resolve().parent.parent
PG = pathlib.Path(os.environ.get("PGBIN_OVERRIDE") or "/usr/lib/postgresql/17/bin")
M = W / "supabase/migrations"
SCHEMA = M / "20261230250000_offer_links_schema.sql"
RPCS = M / "20261230251000_offer_links_rpcs.sql"
RB_SCHEMA = M / "rollbacks/20261230250000_offer_links_schema.rollback.sql"
RB_RPCS = M / "rollbacks/20261230251000_offer_links_rpcs.rollback.sql"
T = tempfile.mkdtemp(prefix="offer-links-245-", dir="/tmp")
PORT = "55456"
passed = failed = 0

def run(args, **kw):
    return subprocess.run([str(a) for a in args], text=True, capture_output=True, **kw)

def psql_args():
    return [PG / "psql", "-X", "-h", T, "-p", PORT, "-U", "postgres", "-d", "postgres", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]

def sql(query, user=None, role="authenticated", error=False):
    pre = ""
    if role != "postgres":
        claims = {"role": role}
        if user:
            claims["sub"] = user
            claims["aud"] = "authenticated"
        pre = "SET ROLE %s; SELECT set_config('request.jwt.claims', '%s', false);\n" % (role, json.dumps(claims))
    p = run(psql_args(), input=pre + query)
    if error:
        if p.returncode == 0:
            return "no error: " + p.stdout.strip()
        for line in p.stderr.splitlines():
            if "ERROR:" in line:
                return line.split("ERROR:", 1)[1].strip()
        return p.stderr.strip()
    if p.returncode:
        raise RuntimeError(p.stderr + "\nSQL: " + query)
    lines = [l for l in p.stdout.splitlines() if l]
    if pre:
        lines = lines[1:]
    return "\n".join(lines)

def db(query, **kw):
    return sql(query, role="postgres", **kw)

def check(name, actual, expected):
    global passed, failed
    if actual == expected:
        passed += 1
        print("PASS", name)
    else:
        failed += 1
        print("FAIL %s: expected [%s] got [%s]" % (name, expected, actual))

def j(s):
    return json.loads(s)

def user(role="renter", age_days=0, confirmed=True, admin=None, anonymous=False):
    uid = db("select gen_random_uuid()")
    db(f"insert into auth.users(id, created_at, email_confirmed_at, is_anonymous) values ('{uid}', now() - interval '{age_days} days', {'now()' if confirmed else 'null'}, {str(anonymous).lower()});"
       f" insert into public.users(id,email,role) values ('{uid}','{uid}@example.test','{role}');")
    if admin:
        db(f"insert into public.admin_users(user_id, role) values ('{uid}', '{admin}')")
    return uid

def create(admin, plan, value, unit, max_uses="1", extra=""):
    mu = "null" if max_uses is None else str(max_uses)
    return j(sql(f"select public.admin_create_offer_link('{plan}', {value}, '{unit}', {mu}{extra})", user=admin))

def redeem(uid, code, role="authenticated"):
    return j(sql(f"select public.redeem_offer_link('{code}')", user=uid, role=role))

def preview(code, role="anon", uid=None):
    return j(sql(f"select public.get_offer_link_preview('{code}')", user=uid, role=role))

try:
    p = run([PG/"initdb","-D",T+"/data","-U","postgres","-A","trust","--no-locale","-E","UTF8"])
    if p.returncode: raise RuntimeError(p.stderr)
    p = run([PG/"pg_ctl","-D",T+"/data","-l",T+"/log","-o",f"-k {T} -p {PORT} -c listen_addresses='' -c fsync=off","-w","start"])
    if p.returncode: raise RuntimeError(p.stderr)
    for f in ["tests/fixtures/sweep1230ProductionSchema.sql", "tests/fixtures/offerLinks245ProductionSchema.sql",
              "supabase/migrations/20261230250000_offer_links_schema.sql", "supabase/migrations/20261230251000_offer_links_rpcs.sql"]:
        p = run(psql_args() + ["-f", str(W/f)])
        if p.returncode: raise RuntimeError(f + ": " + p.stderr)

    admin = user(admin="super_admin")
    support = user(admin="support")
    r1 = user(); r2 = user(); r3 = user()
    h1 = user("host")

    # --- security attributes
    for fn in ["admin_create_offer_link","admin_set_offer_link_active","admin_list_offer_links","admin_offer_link_redemptions","get_offer_link_preview","redeem_offer_link","track_offer_link_event","get_my_effective_plan"]:
        attrs = db(f"select prosecdef::text||'|'||array_to_string(proconfig,',')||'|'||pg_get_userbyid(proowner) from pg_proc where proname='{fn}' and pronamespace='public'::regnamespace")
        check(f"{fn} definer, search_path='', owner postgres", attrs, 'true|search_path=""|postgres')
        check(f"{fn} no PUBLIC execute", db(f"select count(*) from pg_proc p, aclexplode(p.proacl) a where p.proname='{fn}' and a.grantee=0 and a.privilege_type='EXECUTE'"), "0")
    for fn, sig in [("admin_create_offer_link","text,integer,text,integer,timestamptz,boolean,text,text"),("redeem_offer_link","text"),("get_my_effective_plan",""),("admin_list_offer_links","integer,integer")]:
        check(f"anon cannot execute {fn}", db(f"select has_function_privilege('anon','public.{fn}({sig})','execute')"), "f")
    check("anon can preview", db("select has_function_privilege('anon','public.get_offer_link_preview(text)','execute')"), "t")
    check("anon can track", db("select has_function_privilege('anon','public.track_offer_link_event(text,text,text,text)','execute')"), "t")

    # --- admin create
    c = create(admin, "plus", 3, "month", 1)
    check("admin creates one-time plus link", c["status"], "created")
    check("token is 22 base62 chars (128 bits)", db(f"select length(token) between 21 and 22 and token ~ '^[0-9A-Za-z]+$' from offer_links where id='{c['id']}'"), "t")
    tok1 = c["token"]
    check("regular user cannot create", sql("select public.admin_create_offer_link('plus', 1, 'month')", user=r1, error=True).startswith("42501"), True)
    check("support staff cannot create", sql("select public.admin_create_offer_link('plus', 1, 'month')", user=support, error=True).startswith("42501"), True)
    check("anon cannot create", sql("select public.admin_create_offer_link('plus', 1, 'month')", role="anon", error=True).startswith("42501"), True)
    check("invalid plan rejected", create(admin, "gold", 1, "month")["status"], "invalid")
    check("invalid unit rejected", create(admin, "plus", 1, "year")["status"], "invalid")
    check("zero duration rejected", create(admin, "plus", 0, "day")["status"], "invalid")
    check("max_uses 0 rejected", create(admin, "plus", 1, "day", 0)["status"], "invalid")
    ca = create(admin, "elite", 2, "week", None, ", null, false, 'Bronx-Spring', 'IG post'")
    check("alias link created unlimited", (ca["status"], ca["max_uses"], ca["path"]), ("created", None, "/offer/Bronx-Spring"))
    check("alias unique case-insensitively", create(admin, "plus", 1, "day", 5, ", null, false, 'bronx-spring'")["status"], "alias_taken")
    check("bad alias rejected", create(admin, "plus", 1, "day", 5, ", null, false, 'a b'")["status"], "invalid")

    # --- preview
    check("anon preview valid", preview(tok1)["state"], "valid")
    pv = preview("BRONX-SPRING")
    check("preview by alias case-insensitive returns terms", (pv["state"], pv["plan"], pv["duration_value"], pv["duration_unit"]), ("valid", "elite", 2, "week"))
    check("preview has no user data or token", sorted(pv.keys()), sorted(["state","plan","audience","duration_value","duration_unit","new_accounts_only","expires_at"]))
    check("preview unknown", preview("nope")["state"], "not_found")
    check("preview does not consume", db(f"select current_uses from offer_links where id='{c['id']}'"), "0")

    # --- redeem happy path, billing_launch default
    check("default start mode", db("select gift_start_mode from offer_link_settings"), "billing_launch")
    g = redeem(r1, tok1)
    check("redeem granted", g["status"], "granted")
    check("billing_launch: starts_at null until launch", (g["starts_at"], g["ends_at"], g["pending_start"]), (None, None, True))
    check("grant stores duration", db(f"select duration_value||' '||duration_unit||' '||start_mode from user_plan_grants where user_id='{r1}'"), "3 month billing_launch")
    check("uses incremented", db(f"select current_uses from offer_links where id='{c['id']}'"), "1")
    again = redeem(r1, tok1)
    check("same user retry is idempotent", again["status"], "already_redeemed")
    check("retry does not add a use", db(f"select current_uses from offer_links where id='{c['id']}'"), "1")
    check("one-time link used up for others", redeem(r2, tok1)["status"], "used_up")
    check("preview shows used_up", preview(tok1)["state"], "used_up")
    check("host cannot redeem renter plan", redeem(h1, "bronx-spring")["status"], "wrong_audience")

    eff = j(sql("select public.get_my_effective_plan()", user=r1))
    check("pending gift listed, not yet effective", (eff["renter"]["plan"], len(eff["pending_gifts"])), ("free", 1))
    db("update offer_link_settings set billing_launched_at = now() - interval '1 day'")
    eff = j(sql("select public.get_my_effective_plan()", user=r1))
    check("after billing launch pending gift becomes plus", (eff["renter"]["plan"], eff["renter"]["source"], len(eff["pending_gifts"])), ("plus", "gift", 0))
    check("gift ends 3 calendar months after launch", db(f"select (w.ends_at = ((w.starts_at at time zone 'America/New_York') + interval '3 months') at time zone 'America/New_York')::text from user_plan_grants g, lateral private.offer_grant_window(g) w where g.user_id='{r1}'"), "true")
    db("update offer_link_settings set billing_launched_at = now() - interval '4 months'; update user_plan_grants set created_at = now() - interval '5 months' where user_id='%s'" % r1)
    eff = j(sql("select public.get_my_effective_plan()", user=r1))
    check("gift expired after its window", eff["renter"]["plan"], "free")
    db("update offer_link_settings set billing_launched_at = null")

    # --- immediate mode
    db("update offer_link_settings set gift_start_mode = 'immediate'")
    ci = create(admin, "elite", 10, "day", 5)
    gi = redeem(r2, ci["token"])
    check("immediate: starts now", (gi["status"], gi["pending_start"], gi["start_mode"]), ("granted", False, "immediate"))
    check("immediate: ends_at = start + 10 days", db(f"select (ends_at = starts_at + interval '10 days')::text from user_plan_grants where user_id='{r2}'"), "true")
    eff = j(sql("select public.get_my_effective_plan()", user=r2))
    check("immediate gift effective right away", (eff["renter"]["plan"], eff["renter"]["source"]), ("elite", "gift"))
    db("update offer_link_settings set gift_start_mode = 'billing_launch'")

    # --- best of paid and gift
    db(f"insert into renter_plan_subscriptions(user_id, plan, status) values ('{r2}', 'plus', 'active')")
    eff = j(sql("select public.get_my_effective_plan()", user=r2))
    check("elite gift beats paid plus", (eff["renter"]["plan"], eff["renter"]["source"], eff["renter"]["paid_plan"]), ("elite", "gift", "plus"))
    db(f"update renter_plan_subscriptions set plan='elite' where user_id='{r2}'")
    db(f"update user_plan_grants set plan='plus' where user_id='{r2}'")
    eff = j(sql("select public.get_my_effective_plan()", user=r2))
    check("paid elite beats plus gift", (eff["renter"]["plan"], eff["renter"]["source"]), ("elite", "paid"))
    db(f"update user_plan_grants set revoked_at = now() where user_id='{r2}'")
    # webhook simulation: overwrite subscription row, grants untouched
    before = db("select count(*)||':'||coalesce(md5(string_agg(g::text, '|' order by g.id)),'') from user_plan_grants g")
    db(f"update renter_plan_subscriptions set status='cancelled', plan='plus' where user_id='{r2}'")
    db(f"insert into subscriptions(user_id, plan, status) values ('{r1}', 'basic', 'active') on conflict (user_id) do update set status='active'")
    after = db("select count(*)||':'||coalesce(md5(string_agg(g::text, '|' order by g.id)),'') from user_plan_grants g")
    check("subscription writes leave gifts untouched", before, after)

    # --- host gift
    db("update offer_link_settings set gift_start_mode = 'immediate'")
    ch = create(admin, "pro", 1, "month", None)
    gh = redeem(h1, ch["token"])
    check("host redeems host pro gift", (gh["status"], gh["audience"]), ("granted", "host"))
    eff = j(sql("select public.get_my_effective_plan()", user=h1))
    check("host effective plan pro from gift", (eff["host"]["plan"], eff["host"]["source"]), ("pro", "gift"))
    check("renter cannot redeem host plan", redeem(r3, ch["token"])["status"], "wrong_audience")
    db("update offer_link_settings set gift_start_mode = 'billing_launch'")

    # --- unlimited, alias redemption, N cap
    for u in [user(), user(), user()]:
        pass
    cu = create(admin, "plus", 1, "week", None)
    oks = [redeem(user(), cu["token"])["status"] for _ in range(4)]
    check("unlimited link grants everyone", oks, ["granted"] * 4)
    cn = create(admin, "plus", 1, "day", 2)
    res = [redeem(user(), cn["token"])["status"] for _ in range(3)]
    check("N=2 cap: third refused", res, ["granted", "granted", "used_up"])
    alias_user = user()
    check("redeem by alias case-insensitive", redeem(alias_user, "BRONX-spring")["status"], "granted")
    check("redeemed_via alias recorded", db(f"select redeemed_via from offer_link_redemptions where user_id='{alias_user}'"), "alias")

    # --- off / expiry
    co = create(admin, "plus", 1, "month", None)
    off = j(sql(f"select public.admin_set_offer_link_active('{co['id']}', false)", user=admin))
    check("admin turns link off", (off["status"], off["is_active"]), ("updated", False))
    check("off link refuses", redeem(user(), co["token"])["status"], "off")
    check("preview off", preview(co["token"])["state"], "off")
    j(sql(f"select public.admin_set_offer_link_active('{co['id']}', true)", user=admin))
    check("turned back on works", redeem(user(), co["token"])["status"], "granted")
    check("regular user cannot toggle", sql(f"select public.admin_set_offer_link_active('{co['id']}', false)", user=r1, error=True).startswith("42501"), True)
    ce = create(admin, "plus", 1, "month", None, ", now() + interval '1 hour'")
    db(f"update offer_links set expires_at = now() - interval '1 minute' where id='{ce['id']}'")
    check("expired link refuses", redeem(user(), ce["token"])["status"], "expired")
    check("preview expired", preview(ce["token"])["state"], "expired")
    check("failed attempts consume nothing", db(f"select current_uses from offer_links where id in ('{ce['id']}')"), "0")

    # --- new accounts only
    cnew = create(admin, "plus", 1, "month", None, ", null, true")
    old = user(age_days=30)
    fresh = user(age_days=1)
    check("new-accounts-only refuses old account", redeem(old, cnew["token"])["status"], "new_accounts_only")
    check("new-accounts-only allows new account", redeem(fresh, cnew["token"])["status"], "granted")
    check("preview shows new_accounts_only", preview(cnew["token"])["new_accounts_only"], True)

    # --- account checks
    cv = create(admin, "plus", 1, "month", None)
    check("unverified account refused", redeem(user(confirmed=False), cv["token"])["status"], "unverified")
    check("anonymous auth user refused", redeem(user(anonymous=True), cv["token"])["status"], "account_ineligible")
    check("unknown code", redeem(user(), "doesnotexist")["status"], "not_found")
    check("anon cannot redeem", sql("select public.redeem_offer_link('x')", role="anon", error=True).startswith("42501"), True)
    check("authenticated without sub is unauthenticated", redeem(None, cv["token"])["status"], "unauthenticated")

    # --- rate limit
    rl = user()
    for _ in range(10):
        redeem(rl, "bad-code")
    check("11th failed attempt is rate limited", redeem(rl, cv["token"])["status"], "rate_limited")

    # --- concurrency: two parallel redeems of a 1-use link
    cc = create(admin, "plus", 1, "month", 1)
    ua, ub = user(), user()
    def par(uid):
        return redeem(uid, cc["token"])["status"]
    with concurrent.futures.ThreadPoolExecutor(2) as ex:
        out = sorted(ex.map(par, [ua, ub]))
    check("parallel redeem of 1-use link: exactly one granted", out, ["granted", "used_up"])
    check("parallel: one redemption row", db(f"select count(*) from offer_link_redemptions where link_id='{cc['id']}'"), "1")
    check("parallel: current_uses 1", db(f"select current_uses from offer_links where id='{cc['id']}'"), "1")
    # N=3 with 6 parallel users
    c3 = create(admin, "plus", 1, "month", 3)
    us = [user() for _ in range(6)]
    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        out = list(ex.map(lambda u: redeem(u, c3["token"])["status"], us))
    check("parallel N=3 with 6 users: exactly 3 granted", out.count("granted"), 3)
    # same user double click
    cd = create(admin, "plus", 1, "month", 5)
    ud = user()
    with concurrent.futures.ThreadPoolExecutor(2) as ex:
        out = sorted(ex.map(lambda u: redeem(u, cd["token"])["status"], [ud, ud]))
    check("same user double click: one grant", out, ["already_redeemed", "granted"])
    check("double click uses 1", db(f"select current_uses from offer_links where id='{cd['id']}'"), "1")

    # --- tracking
    t1 = j(sql(f"select public.track_offer_link_event('{cu['token']}', 'click', 'visitor-a', 'web')", role="anon"))
    t2 = j(sql(f"select public.track_offer_link_event('{cu['token']}', 'click', 'visitor-a', 'web')", role="anon"))
    check("click recorded then deduped", (t1["status"], t2["status"]), ("recorded", "duplicate"))
    check("unknown code ignored", j(sql("select public.track_offer_link_event('zzz', 'click')", role="anon"))["status"], "ignored")
    check("redeem events not client-writable", j(sql(f"select public.track_offer_link_event('{cu['token']}', 'redeem_success')", role="anon"))["status"], "invalid_event")
    check("events store no raw visitor id", db("select count(*) from offer_link_events where visitor_hash = 'visitor-a'"), "0")

    # --- admin list / redemptions
    lst = j(sql("select public.admin_list_offer_links()", user=admin))
    row = [x for x in lst["links"] if x["id"] == cu["id"]][0]
    check("admin list counts redemptions and clicks", (row["redemptions"], row["clicks"]), (4, 1))
    check("regular user cannot list", sql("select public.admin_list_offer_links()", user=r1, error=True).startswith("42501"), True)
    red = j(sql(f"select public.admin_offer_link_redemptions('{cu['id']}')", user=admin))
    check("admin sees redemptions", len(red["redemptions"]), 4)
    check("regular user cannot read redemptions list", sql(f"select public.admin_offer_link_redemptions('{cu['id']}')", user=r1, error=True).startswith("42501"), True)

    # --- RLS
    check("user reads only own grants", db_count := sql("select count(*) from user_plan_grants", user=r1), db(f"select count(*) from user_plan_grants where user_id='{r1}'"))
    check("user reads only own redemptions", sql("select count(*) from offer_link_redemptions", user=r1), db(f"select count(*) from offer_link_redemptions where user_id='{r1}'"))
    check("user cannot read links (tokens)", sql("select count(*) from offer_links", user=r1, error=True).startswith("42501"), True)
    check("anon cannot read links", sql("select count(*) from offer_links", role="anon", error=True).startswith("42501"), True)
    check("anon cannot read grants", sql("select count(*) from user_plan_grants", role="anon", error=True).startswith("42501"), True)
    check("user cannot read events", sql("select count(*) from offer_link_events", user=r1, error=True).startswith("42501"), True)
    check("user cannot read settings", sql("select count(*) from offer_link_settings", user=r1, error=True).startswith("42501"), True)
    check("user cannot insert grant", sql(f"insert into user_plan_grants(user_id, audience, plan, duration_value, duration_unit, start_mode) values ('{r1}','renter','elite',12,'month','immediate')", user=r1, error=True).startswith("42501"), True)
    check("user cannot update own grant", sql("update user_plan_grants set plan='elite'", user=r1, error=True).startswith("42501"), True)
    check("user cannot insert redemption", sql(f"insert into offer_link_redemptions(link_id,user_id,plan,audience,duration_value,duration_unit,redeemed_via) values ('{cu['id']}','{r1}','plus','renter',1,'day','token')", user=r1, error=True).startswith("42501"), True)
    check("user cannot update link uses", sql("update offer_links set current_uses = 0", user=r1, error=True).startswith("42501"), True)
    for t in ["offer_links","offer_link_redemptions","user_plan_grants","offer_link_events","offer_link_settings","offer_link_attempts"]:
        check(f"RLS on {t}", db(f"select relrowsecurity from pg_class where oid='public.{t}'::regclass"), "t")

    # --- legacy promo tables locked
    pc = db("insert into promo_codes(code, max_uses) values ('OLD', 5) returning id")
    check("legacy: user cannot self-insert redemption", sql(f"insert into promo_code_redemptions(promo_code_id,user_id) values ('{pc}','{r1}')", user=r1, error=True).startswith("42501"), True)
    check("legacy: anon cannot insert redemption", sql(f"insert into promo_code_redemptions(promo_code_id,user_id) values ('{pc}','{r1}')", role="anon", error=True).startswith("42501"), True)
    check("legacy: user cannot bump current_uses", sql("update promo_codes set current_uses = 1", user=r1, error=True).startswith("42501"), True)
    check("legacy: self-insert policy dropped", db("select count(*) from pg_policies where tablename='promo_code_redemptions' and policyname='Users can insert own redemptions'"), "0")
    check("legacy: user still reads own redemptions", sql("select count(*) from promo_code_redemptions", user=r1), "0")

    # --- rollbacks
    for f in [RB_RPCS, RB_SCHEMA]:
        p = run(psql_args() + ["-f", str(W/f)])
        check(f"rollback {f.name} applies", p.returncode, 0)
    check("rollback removes new tables", db("select count(*) from pg_class where relnamespace='public'::regnamespace and relname like 'offer_link%' or relname='user_plan_grants'"), "0")
    check("rollback removes functions", db("select count(*) from pg_proc where proname in ('redeem_offer_link','get_offer_link_preview','admin_create_offer_link','get_my_effective_plan')"), "0")
    check("rollback restores legacy insert policy", db("select count(*) from pg_policies where tablename='promo_code_redemptions' and policyname='Users can insert own redemptions'"), "1")
    check("rollback restores legacy insert grant", db("select has_table_privilege('authenticated','public.promo_code_redemptions','insert')"), "t")
    for f in [SCHEMA, RPCS]:
        p = run(psql_args() + ["-f", str(W/f)])
        check(f"re-apply {f.name}", p.returncode, 0)
finally:
    run([PG/"pg_ctl","-D",T+"/data","-m","immediate","-w","stop"])
    subprocess.run(["rm","-rf",T])

print(f"\n{passed} passed, {failed} failed")
raise SystemExit(1 if failed else 0)
