#!/usr/bin/env python3
"""Local-only PostgreSQL test for CTO-245 migration 252000. Never connects to production."""
import json, os, pathlib, subprocess, tempfile
W = pathlib.Path(__file__).resolve().parent.parent
PG = pathlib.Path(os.environ.get("PGBIN_OVERRIDE") or "/usr/lib/postgresql/17/bin")
M = W / "supabase/migrations"
T = tempfile.mkdtemp(prefix="offer-links-245b-", dir="/tmp")
PORT = "55457"
passed = failed = 0
def run(args, **kw): return subprocess.run([str(a) for a in args], text=True, capture_output=True, **kw)
def psql_args(): return [PG/"psql","-X","-h",T,"-p",PORT,"-U","postgres","-d","postgres","-q","-At","-v","ON_ERROR_STOP=1"]
def sql(q, user=None, role="authenticated", error=False):
    pre = ""
    if role != "postgres":
        c = {"role": role}
        if user: c["sub"] = user
        pre = "SET ROLE %s; SELECT set_config('request.jwt.claims', '%s', false);\n" % (role, json.dumps(c))
    p = run(psql_args(), input=pre + q)
    if error:
        return "no error" if p.returncode == 0 else p.stderr
    if p.returncode: raise RuntimeError(p.stderr + "\nSQL: " + q)
    lines = [l for l in p.stdout.splitlines() if l]
    return "\n".join(lines[1:] if pre else lines)
def db(q): return sql(q, role="postgres")
def check(n, a, e):
    global passed, failed
    if a == e: passed += 1; print("PASS", n)
    else: failed += 1; print("FAIL %s: expected [%s] got [%s]" % (n, e, a))
def j(s): return json.loads(s)
def user(role="renter", admin=None):
    uid = db("select gen_random_uuid()")
    db(f"insert into auth.users(id, created_at, email_confirmed_at) values ('{uid}', now(), now()); insert into public.users(id,email,role) values ('{uid}','{uid}@example.test','{role}');")
    if admin: db(f"insert into public.admin_users(user_id, role) values ('{uid}', '{admin}')")
    return uid
def create(a, plan, v, unit, mu="1", extra=""):
    return j(sql(f"select public.admin_create_offer_link('{plan}', {v}, '{unit}', {'null' if mu is None else mu}{extra})", user=a))
def redeem(u, code): return j(sql(f"select public.redeem_offer_link('{code}')", user=u))
def eff(u): return j(sql("select public.get_my_effective_plan()", user=u))
def gifts(u): return j(sql("select public.get_my_offer_gifts()", user=u))

try:
    p = run([PG/"initdb","-D",T+"/data","-U","postgres","-A","trust","--no-locale","-E","UTF8"])
    if p.returncode: raise RuntimeError(p.stderr)
    p = run([PG/"pg_ctl","-D",T+"/data","-l",T+"/log","-o",f"-k {T} -p {PORT} -c listen_addresses='' -c fsync=off","-w","start"])
    if p.returncode: raise RuntimeError(p.stderr)
    for f in ["tests/fixtures/sweep1230ProductionSchema.sql","tests/fixtures/offerLinks245ProductionSchema.sql",
              "supabase/migrations/20261230250000_offer_links_schema.sql","supabase/migrations/20261230251000_offer_links_rpcs.sql",
              "supabase/migrations/20261230252000_offer_links_admin_and_stacking.sql"]:
        p = run(psql_args()+["-f", str(W/f)])
        if p.returncode: raise RuntimeError(f + ": " + p.stderr)
    print("migrations applied")
    for fn in ["admin_get_offer_link_settings","admin_set_billing_launched_at","admin_set_offer_new_account_days","admin_revoke_plan_grant","get_my_offer_gifts","admin_create_offer_link","admin_offer_link_redemptions"]:
        attrs = db(f"select prosecdef::text||'|'||array_to_string(proconfig,',') from pg_proc where proname='{fn}' and pronamespace='public'::regnamespace")
        check(f"{fn} definer search_path=''", attrs, 'true|search_path=""')
        check(f"{fn} anon no execute", db(f"select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where proname='{fn}'"), "f")
        check(f"{fn} no PUBLIC execute", db(f"select count(*) from pg_proc p, aclexplode(p.proacl) a where p.proname='{fn}' and a.grantee=0"), "0")

    admin = user(admin="super_admin"); support = user(admin="support"); r1 = user(); r2 = user()
    for q in ["select public.admin_get_offer_link_settings()", "select public.admin_set_billing_launched_at(now())", "select public.admin_set_offer_new_account_days(3)", f"select public.admin_revoke_plan_grant(gen_random_uuid())"]:
        check("non-admin refused: " + q[:45], "42501" in sql(q, user=r1, error=True) or "not authorized" in sql(q, user=r1, error=True), True)
        check("support refused: " + q[:45], "not authorized" in sql(q, user=support, error=True), True)
    check("anon cannot read gifts", "permission denied" in sql("select public.get_my_offer_gifts()", role="anon", error=True), True)

    # rule 7
    check("alias refused on one-person link", create(admin,"plus",1,"month",1,", null, false, 'ONEGUY'")["status"], "alias_not_allowed")
    check("alias ok on N link", create(admin,"plus",1,"month",5,", null, false, 'FIVE'")["status"], "created")
    check("alias ok on unlimited", create(admin,"plus",1,"month",None,", null, false, 'MANY'")["status"], "created")
    check("one-person without alias ok", create(admin,"plus",1,"month",1)["status"], "created")

    # setting 4
    check("default new_account_days 7", j(sql("select public.admin_get_offer_link_settings()", user=admin))["new_account_days"], 7)
    check("set new_account_days 14", j(sql("select public.admin_set_offer_new_account_days(14)", user=admin))["new_account_days"], 14)
    c = create(admin,"plus",1,"month",3)
    check("new link copies setting", db(f"select new_account_days from offer_links where id='{c['id']}'"), "14")
    check("bad days rejected", j(sql("select public.admin_set_offer_new_account_days(0)", user=admin))["status"], "invalid")
    sql("select public.admin_set_offer_new_account_days(7)", user=admin)

    # stacking during beta (pending)
    a = create(admin,"plus",3,"month",None); b = create(admin,"plus",1,"month",None); e = create(admin,"elite",1,"month",None)
    check("redeem plus 3 months", redeem(r1, a["token"])["status"], "granted")
    check("redeem plus 1 month", redeem(r1, b["token"])["status"], "granted")
    check("redeem elite 1 month", redeem(r1, e["token"])["status"], "granted")
    gs = gifts(r1)["gifts"]
    check("beta gifts pending", [g["pending"] for g in gs], [True, True, True])
    check("pending list in effective plan", len(eff(r1)["pending_gifts"]), 3)

    # launch
    launch = db("select now() - interval '1 day'")
    check("admin sets billing launch", j(sql(f"select public.admin_set_billing_launched_at('{launch}')", user=admin))["status"], "updated")
    gs = gifts(r1)["gifts"]
    p3 = [g for g in gs if g["plan"]=="plus" and g["duration_value"]==3][0]
    p1 = [g for g in gs if g["plan"]=="plus" and g["duration_value"]==1][0]
    el = [g for g in gs if g["plan"]=="elite"][0]
    check("second plus gift starts when first ends", p1["starts_at"], p3["ends_at"])
    check("chained end adds up (4 months)", db(f"select ('{p1['ends_at']}'::timestamptz = ('{p3['starts_at']}'::timestamptz at time zone 'America/New_York' + interval '4 months') at time zone 'America/New_York')"), "t")
    check("different plan does not chain", db(f"select abs(extract(epoch from '{el['starts_at']}'::timestamptz - '{p3['starts_at']}'::timestamptz)) < 1"), "t")
    ep = eff(r1)
    check("effective renter plan is highest active (elite)", ep["renter"]["plan"], "elite")

    # after launch, new gift chains after latest same-plan grant
    d = create(admin,"plus",2,"week",None)
    g = redeem(r1, d["token"])
    check("post-launch redeem granted", g["status"], "granted")
    gs = gifts(r1)["gifts"]
    w2 = [x for x in gs if x["duration_unit"]=="week"][0]
    check("post-launch gift chains after previous plus end", w2["starts_at"], p1["ends_at"])

    # higher plan already active: gift still redeems, no downgrade
    check("elite still effective after plus gifts", eff(r1)["renter"]["plan"], "elite")

    # revoke
    gid = db(f"select id from user_plan_grants where user_id='{r1}' and plan='elite'")
    red = j(sql(f"select public.admin_offer_link_redemptions('{e['id']}')", user=admin))["redemptions"][0]
    check("redemptions include grant_id", red["grant_id"], gid)
    check("revoke", j(sql(f"select public.admin_revoke_plan_grant('{gid}', 'test')", user=admin))["status"], "revoked")
    check("revoke idempotent", j(sql(f"select public.admin_revoke_plan_grant('{gid}')", user=admin))["status"], "already_revoked")
    check("redemption marked revoked", db(f"select status from offer_link_redemptions where id='{red['redemption_id']}'"), "revoked")
    check("after elite revoke, plus gift effective", eff(r1)["renter"]["plan"], "plus")
    gs = gifts(r1)["gifts"]
    check("revoked gift visible to owner", [x["revoked_at"] is not None for x in gs if x["plan"]=="elite"], [True])
    check("revoke unknown", j(sql("select public.admin_revoke_plan_grant(gen_random_uuid())", user=admin))["status"], "not_found")

    # revoke middle of chain slides later grant earlier
    gs = gifts(r1)["gifts"]
    p3gid = db(f"select g.id from user_plan_grants g where g.user_id='{r1}' and g.plan='plus' and g.duration_value=3")
    sql(f"select public.admin_revoke_plan_grant('{p3gid}')", user=admin)
    gs = gifts(r1)["gifts"]
    p1b = [x for x in gs if x["plan"]=="plus" and x["duration_value"]==1][0]
    check("later plus gift moves up after revoke", db(f"select abs(extract(epoch from '{p1b['starts_at']}'::timestamptz - '{p3['starts_at']}'::timestamptz)) < 1"), "t")

    # clear launch -> pending again
    sql("select public.admin_set_billing_launched_at(null)", user=admin)
    r3 = user()
    redeem(r3, b["token"])
    check("clearing launch makes beta gifts pending", gifts(r3)["gifts"][0]["pending"], True)

    # rollback
    p = run(psql_args()+["-f", str(M/"rollbacks/20261230252000_offer_links_admin_and_stacking.rollback.sql")])
    check("rollback runs", p.returncode, 0)
    if p.returncode: print(p.stderr)
    check("rollback drops new functions", db("select count(*) from pg_proc where proname in ('get_my_offer_gifts','admin_revoke_plan_grant','admin_set_billing_launched_at')"), "0")
    check("rollback restores alias on one-person", create(admin,"plus",1,"month",1,", null, false, 'BACKAGAIN'")["status"], "created")
    p = run(psql_args()+["-f", str(M/"20261230252000_offer_links_admin_and_stacking.sql")])
    check("re-apply 252000", p.returncode, 0)
finally:
    run([PG/"pg_ctl","-D",T+"/data","-m","immediate","stop"])
print(f"\n{passed} passed, {failed} failed")
