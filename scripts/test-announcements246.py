#!/usr/bin/env python3
"""Local-only PostgreSQL test for CTO-246 announcements. Never connects to production."""
import json, os, pathlib, subprocess, tempfile

W = pathlib.Path(__file__).resolve().parent.parent
PG = pathlib.Path("/usr/lib/postgresql/17/bin")
M = W / "supabase/migrations"
T = tempfile.mkdtemp(prefix="announcements-246-", dir="/tmp")
PORT = "55468"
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

def db(q):
    return sql(q, role="postgres")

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

def user(role="renter", admin=None, email=None, **flags):
    uid = db("select gen_random_uuid()")
    em = email or (uid + "@example.test")
    db("insert into auth.users(id, email) values ('%s', '%s'); insert into public.users(id,email,role) values ('%s','%s','%s');" % (uid, em, uid, em, role))
    for k, v in flags.items():
        db("update public.users set %s = %s where id = '%s'" % (k, v, uid))
    if admin:
        db("insert into public.admin_users(user_id, role) values ('%s', '%s')" % (uid, admin))
    return uid

def create(admin, aud, channels="{email,in_app,push}", title="Hello"):
    return j(sql("select public.admin_create_announcement('%s', 'Body **bold**', '%s', '%s')" % (title, aud, channels), user=admin))

try:
    p = run([PG/"initdb","-D",T+"/data","-U","postgres","-A","trust","--no-locale","-E","UTF8"])
    if p.returncode: raise RuntimeError(p.stderr)
    p = run([PG/"pg_ctl","-D",T+"/data","-l",T+"/log","-o",f"-k {T} -p {PORT} -c listen_addresses='' -c fsync=off","-w","start"])
    if p.returncode: raise RuntimeError(p.stderr)
    for f in ["tests/fixtures/sweep1230ProductionSchema.sql", "/workspace/cto245-offer-links/wt/tests/fixtures/offerLinks245ProductionSchema.sql",
              "tests/fixtures/announcements246ProductionSchema.sql",
              "supabase/migrations/20261230260000_announcements_schema.sql",
              "supabase/migrations/20261230261000_announcements_rpcs.sql",
              "supabase/migrations/20261230262000_announcements_worker.sql",
              "supabase/migrations/20261230263000_announcements_step2.sql",
              "supabase/migrations/20261230264000_announcement_stats.sql",
              "supabase/migrations/20261230265000_announcement_sms_flag.sql"]:
        p = run(psql_args() + ["-f", str(W/f) if not f.startswith("/") else f])
        if p.returncode: raise RuntimeError(f + ": " + p.stderr)

    check("SMS flag seeded false", db("select value::text from public.app_feature_flags where key='announcement_sms_enabled'"), "false")
    sms_off_user = user("renter")
    check("SMS phone rejected while flag off", sql("select public.set_my_marketing_sms_phone('2125550123')", user=sms_off_user, error=True).startswith("42501"), True)
    db("insert into public.marketing_preferences(user_id) values ('%s') on conflict do nothing" % sms_off_user)
    check("SMS consent rejected while flag off", sql("update public.marketing_preferences set sms_marketing=true where user_id='%s'" % sms_off_user, error=True).startswith("42501"), True)
    db("delete from public.marketing_preferences where user_id='%s'" % sms_off_user)
    db("delete from public.users where id='%s'" % sms_off_user)
    # Existing consent tests exercise the future enabled state.
    db("update public.app_feature_flags set value='true'::jsonb where key='announcement_sms_enabled'")
    admin = user(admin="super_admin")
    support = user(admin="support")
    r = [user("renter") for _ in range(4)]
    h = [user("host") for _ in range(2)]
    deleted = user("renter", is_deleted="true")
    restricted = user("host", account_restricted="true")
    banned = user("renter", status="'banned'")
    authbanned = user("renter"); db("update auth.users set banned_until = now() + interval '1 day' where id='%s'" % authbanned)
    t1 = user("renter", email="qa+xplat2-abc@example.com")
    t2 = user("host", email="bot@mail.grokbot.com")
    db("insert into public.push_tokens(user_id, token) values ('%s','ExponentPushToken[a]'), ('%s','ExponentPushToken[b]')" % (r[0], h[0]))

    # --- security attributes
    fns = ["admin_create_announcement","admin_update_announcement","admin_list_announcements","admin_preview_audience_count",
           "admin_send_announcement","admin_cancel_announcement","get_my_marketing_preferences","set_my_marketing_preferences",
           "unsubscribe_by_token","announcement_worker_claim","announcement_worker_ensure_prefs","announcement_worker_notify","announcement_worker_finish"]
    for fn in fns:
        attrs = db("select prosecdef::text||'|'||array_to_string(proconfig,',')||'|'||pg_get_userbyid(proowner) from pg_proc where proname='%s' and pronamespace='public'::regnamespace" % fn)
        check(fn + " definer, search_path='', owner postgres", attrs, 'true|search_path=""|postgres')
        check(fn + " no PUBLIC execute", db("select count(*) from pg_proc p, aclexplode(p.proacl) a where p.proname='%s' and a.grantee=0 and a.privilege_type='EXECUTE'" % fn), "0")
    for fn in ["announcement_worker_claim", "announcement_worker_notify", "announcement_worker_finish", "announcement_worker_ensure_prefs"]:
        check("authenticated cannot execute " + fn, db("select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where proname='%s'" % fn), "f")
    check("anon cannot create", db("select has_function_privilege('anon','public.admin_create_announcement(text,text,text,text[])','execute')"), "f")
    check("anon can unsubscribe_by_token", db("select has_function_privilege('anon','public.unsubscribe_by_token(text)','execute')"), "t")
    for t in ["announcements", "announcement_deliveries", "marketing_preferences"]:
        check(t + " RLS on", db("select relrowsecurity from pg_class where oid='public.%s'::regclass" % t), "t")
    check("anon cannot read announcements", sql("select count(*) from public.announcements", role="anon", error=True).startswith("42501"), True)
    check("authenticated cannot read announcements", sql("select count(*) from public.announcements", user=admin, error=True).startswith("42501"), True)
    check("authenticated cannot read deliveries", sql("select count(*) from public.announcement_deliveries", user=r[0], error=True).startswith("42501"), True)
    check("authenticated cannot write deliveries", sql("insert into public.announcement_deliveries(announcement_id,user_id,channel) values (gen_random_uuid(), gen_random_uuid(), 'email')", user=r[0], error=True).startswith("42501"), True)

    # --- admin-only
    check("regular user cannot create", sql("select public.admin_create_announcement('a','b','all','{email}')", user=r[0], error=True).startswith("42501"), True)
    check("support cannot create", sql("select public.admin_create_announcement('a','b','all','{email}')", user=support, error=True).startswith("42501"), True)
    check("anon cannot preview", sql("select public.admin_preview_audience_count('all')", role="anon", error=True).startswith("42501"), True)
    check("regular user cannot preview", sql("select public.admin_preview_audience_count('all')", user=r[0], error=True).startswith("42501"), True)
    c = create(admin, "all")
    check("admin creates draft", (c["status"], c["announcement"]["status"], c["announcement"]["is_test"]), ("created", "draft", False))
    aid = c["announcement"]["id"]
    check("regular user cannot send", sql("select public.admin_send_announcement('%s')" % aid, user=r[0], error=True).startswith("42501"), True)
    check("invalid audience rejected", create(admin, "admins")["status"], "invalid_audience")
    check("invalid channel rejected", create(admin, "all", "{email,fax}")["status"], "invalid_channels")
    check("duplicate channel rejected", create(admin, "all", "{email,email}")["status"], "invalid_channels")
    u = j(sql("select public.admin_update_announcement('%s', 'New title', null, 'renters', null)" % aid, user=admin))
    check("admin updates draft", (u["status"], u["announcement"]["title"], u["announcement"]["audience"]), ("updated", "New title", "renters"))
    sql("select public.admin_update_announcement('%s', null, null, 'all', null)" % aid, user=admin)
    check("list works for admin", j(sql("select public.admin_list_announcements()", user=admin))["total"] >= 1, True)

    # --- audience counts (skip rules)
    pa = j(sql("select public.admin_preview_audience_count('all', '{email,in_app,push,sms}')", user=admin))
    check("email ready flag seeded false", db("select value::text from public.app_feature_flags where key='announcement_email_ready'"), "false")
    check("held email preview is zero", (pa["by_channel"]["email"], pa["email_ready"]), (0, False))
    # Existing eligibility assertions cover the future state when email is available.
    db("update public.app_feature_flags set value='true'::jsonb where key='announcement_email_ready'")
    pa = j(sql("select public.admin_preview_audience_count('all', '{email,in_app,push,sms}')", user=admin))
    check("ready email preview counts recipients", (pa["by_channel"]["email"], pa["email_ready"]), (8, True))
    # eligible: admin + support + 4 renters + 2 hosts = 8 (deleted, restricted, banned, authbanned, 2 test excluded)
    check("all audience excludes deleted/restricted/banned/test", pa["recipients"], 8)
    check("by role", pa["by_role"], {"renter": 6, "host": 2})
    pr = j(sql("select public.admin_preview_audience_count('renters')", user=admin))
    check("renters audience", pr["recipients"], 6)
    ph = j(sql("select public.admin_preview_audience_count('hosts')", user=admin))
    check("hosts audience", ph["recipients"], 2)
    check("push excludes users without marketing push opt-in (step 2)", pa["by_channel"]["push"], 0)
    check("sms none consented", pa["by_channel"]["sms"], 0)
    sql("select public.set_my_marketing_preferences(false, null)", user=r[1])
    check("email excludes opted-out user", j(sql("select public.admin_preview_audience_count('all', '{email}')", user=admin))["by_channel"]["email"], 7)
    check("in_app still includes opted-out user", j(sql("select public.admin_preview_audience_count('all', '{in_app}')", user=admin))["by_channel"]["in_app"], 8)

    # --- preferences RLS and consent
    mp = j(sql("select public.get_my_marketing_preferences()", user=r[2]))
    check("defaults email on, sms off", (mp["email_marketing"], mp["sms_marketing"]), (True, False))
    check("sms on requires consent version", j(sql("select public.set_my_marketing_preferences(null, true)", user=r[2]))["status"], "sms_consent_required")
    j(sql("select public.set_my_marketing_sms_phone('2125550100')", user=r[2]))
    s = j(sql("select public.set_my_marketing_preferences(null, true, 'settings', 'v1')", user=r[2]))
    check("sms consent recorded", s["sms_marketing"], True)
    check("consent evidence stored", db("select sms_consent_at is not null and sms_consent_source='settings' and sms_consent_text_version='v1' from marketing_preferences where user_id='%s'" % r[2]), "t")
    check("sms count now 1", j(sql("select public.admin_preview_audience_count('all', '{sms}')", user=admin))["by_channel"]["sms"], 1)
    sql("select public.get_my_marketing_preferences()", user=r[3])
    db("select private.marketing_prefs_ensure('%s')" % r[3])
    check("user reads own prefs row", sql("select count(*) from public.marketing_preferences", user=r[3]), "1")
    check("user cannot update prefs directly", sql("update public.marketing_preferences set email_marketing = true", user=r[3], error=True).startswith("42501"), True)
    check("user cannot read unsubscribe tokens of others", sql("select count(*) from public.marketing_preferences", user=r[2]), "1")
    check("anon cannot read prefs", sql("select count(*) from public.marketing_preferences", role="anon", error=True).startswith("42501"), True)
    tok = db("select unsubscribe_token from marketing_preferences where user_id='%s'" % r[3])
    check("token >= 128 bits (48 hex)", len(tok) == 48, True)

    # --- unsubscribe token
    a1 = sql("select public.unsubscribe_by_token('%s')" % tok, role="anon")
    a2 = sql("select public.unsubscribe_by_token('deadbeef')", role="anon")
    a3 = sql("select public.unsubscribe_by_token(null)", role="anon")
    check("unsubscribe same response for valid/invalid/null", a1 == a2 == a3, True)
    check("token unsubscribed user", db("select email_marketing = false and unsubscribed_at is not null from marketing_preferences where user_id='%s'" % r[3]), "t")
    check("email excludes unsubscribed", j(sql("select public.admin_preview_audience_count('all', '{email}')", user=admin))["by_channel"]["email"], 6)
    sql("select public.set_my_marketing_preferences(true, null)", user=r[3])
    check("re-subscribe clears unsubscribed_at", db("select email_marketing and unsubscribed_at is null from marketing_preferences where user_id='%s'" % r[3]), "t")

    # --- send / enqueue / idempotency
    snd = j(sql("select public.admin_send_announcement('%s')" % aid, user=admin))
    check("send marks sending", (snd["status"], snd["announcement"]["status"]), ("sending", "sending"))
    n1 = db("select count(*) from announcement_deliveries where announcement_id='%s'" % aid)
    check("enqueued email+in_app+push (push needs opt-in, step 2)", n1, str(7 + 8 + 0))
    again = j(sql("select public.admin_send_announcement('%s')" % aid, user=admin))
    check("second send is idempotent", again["status"], "already_sending")
    check("no duplicate deliveries", db("select count(*) from announcement_deliveries where announcement_id='%s'" % aid), n1)
    check("unique constraint", db("select count(*) from (select 1 from announcement_deliveries group by announcement_id,user_id,channel having count(*)>1) x"), "0")
    check("test accounts not enqueued", db("select count(*) from announcement_deliveries where user_id in ('%s','%s')" % (t1, t2)), "0")
    check("deleted/restricted/banned not enqueued", db("select count(*) from announcement_deliveries where user_id in ('%s','%s','%s','%s')" % (deleted, restricted, banned, authbanned)), "0")
    check("cannot edit after send", j(sql("select public.admin_update_announcement('%s', 'x')" % aid, user=admin))["status"], "not_draft")

    # worker claim
    cl = db("select count(*) from public.announcement_worker_claim('%s', 'in_app', 100)" % aid)
    check("worker claims in_app", cl, "8")
    check("second claim gets nothing", db("select count(*) from public.announcement_worker_claim('%s', 'in_app', 100)" % aid), "0")
    did = db("select id from announcement_deliveries where announcement_id='%s' and channel='in_app' limit 1" % aid)
    nid1 = db("select public.announcement_worker_notify('%s')" % did)
    nid2 = db("select public.announcement_worker_notify('%s')" % did)
    check("notify idempotent", nid1 == nid2 and nid1 != "", True)
    db("update announcement_deliveries set status='sent' where announcement_id='%s' and status='processing'" % aid)
    db("update announcement_deliveries set status='processing', claimed_at = now() - interval '20 minutes' where id = (select id from announcement_deliveries where announcement_id='%s' and channel='email' limit 1)" % aid)
    check("stale processing reclaimed", db("select count(*) from public.announcement_worker_claim('%s', 'email', 100)" % aid), "7")
    db("select public.announcement_worker_finish('%s')" % aid)
    check("not sent while open", db("select status from announcements where id='%s'" % aid), "sending")

    # cancel
    can = j(sql("select public.admin_cancel_announcement('%s')" % aid, user=admin))
    check("cancel sending", can["status"], "cancelled")
    check("open deliveries cancelled", db("select count(*) from announcement_deliveries where announcement_id='%s' and status in ('queued','processing')" % aid), "0")
    check("claim after cancel returns nothing", db("select count(*) from public.announcement_worker_claim('%s', 'push', 100)" % aid), "0")

    # test-to-self
    tadmin = user(admin="super_admin", email="owner+xplat2-self@example.com")
    ts = create(tadmin, "self", "{email,in_app}")
    check("self is test", ts["announcement"]["is_test"], True)
    ps = j(sql("select public.admin_preview_audience_count(null, null, '%s')" % ts["announcement"]["id"], user=tadmin))
    check("test-to-self includes the admin even if test account", ps["recipients"], 1)
    j(sql("select public.admin_send_announcement('%s')" % ts["announcement"]["id"], user=tadmin))
    check("test-to-self enqueues only self", db("select string_agg(distinct user_id::text, ',') from announcement_deliveries where announcement_id='%s'" % ts["announcement"]["id"]), tadmin)

    # worker finish marks sent
    db("update announcement_deliveries set status='sent' where announcement_id='%s'" % ts["announcement"]["id"])
    db("select public.announcement_worker_finish('%s')" % ts["announcement"]["id"])
    check("finish marks sent", db("select status from announcements where id='%s'" % ts["announcement"]["id"]), "sent")
    check("cannot cancel sent", j(sql("select public.admin_cancel_announcement('%s')" % ts["announcement"]["id"], user=admin))["status"], "not_cancellable")


    # ---------- step 2 (263000) ----------
    db("alter table public.users drop constraint users_role_check"); ag = user("agent"); co = user("company"); ll = user("landlord")
    ph = j(sql("select public.admin_preview_audience_count('hosts', '{in_app}')", user=admin))
    check("hosts includes agent, company, landlord", ph["recipients"], 5)
    pp = j(sql("select public.admin_preview_audience_count('all', '{push}')", user=admin))
    check("push preview excludes users without push opt-in", pp["by_channel"]["push"], 0)
    check("push opt-in default false", j(sql("select public.get_my_marketing_preferences()", user=r[0]))["push_marketing"], False)
    j(sql("select public.set_my_marketing_push(true, 'settings')", user=r[0]))
    pp = j(sql("select public.admin_preview_audience_count('all', '{push}')", user=admin))
    check("push preview counts consented user with token", pp["by_channel"]["push"], 1)
    check("anon cannot set push", sql("select public.set_my_marketing_push(true)", role="anon", error=True).startswith("42501"), True)
    bad = j(sql("select public.set_my_marketing_sms_phone('123')", user=r[1]))
    check("invalid phone rejected", bad["status"], "invalid_phone")
    nop = j(sql("select public.set_my_marketing_preferences(null, true, 'settings', 'sms_marketing_consent_v1_2026-12-30')", user=r[1]))
    check("sms on without phone refused", nop["status"], "sms_phone_required")
    sp = j(sql("select public.set_my_marketing_sms_phone('(212) 555-0142')", user=r[1]))
    check("phone normalized to E.164", sp["sms_phone"], "+12125550142")
    on = j(sql("select public.set_my_marketing_preferences(null, true, 'settings', 'sms_marketing_consent_v1_2026-12-30')", user=r[1]))
    check("sms on with phone and consent", on["sms_marketing"], True)
    check("exact consent text stored", db("select sms_consent_text like 'Text me Rhome updates and offers. I agree Always Rhome Inc. may send marketing texts to this number%%Terms · Privacy' and sms_consent_phone = sms_phone from marketing_preferences where user_id='%s'" % r[1]), "t")
    check("welcome text queued", db("select count(*) from marketing_sms_outbox where user_id='%s' and status='queued'" % r[1]), "1")
    check("consent log opt_in", db("select count(*) from marketing_consent_log where user_id='%s' and channel='sms' and action='opt_in'" % r[1]), "1")
    ps2 = j(sql("select public.admin_preview_audience_count('all', '{sms}')", user=admin))
    check("sms preview counts consented with phone", ps2["by_channel"]["sms"], 2)
    ch = j(sql("select public.set_my_marketing_sms_phone('6465550199')", user=r[1]))
    check("phone change clears consent", ch["sms_marketing"], False)
    check("phone change cancels welcome", db("select status from marketing_sms_outbox where user_id='%s'" % r[1]), "cancelled")
    check("rls hides others' prefs", sql("select count(*) from public.marketing_preferences where user_id='%s'" % r[1], user=r[2]), "0")
    check("anon cannot read prefs", sql("select count(*) from public.marketing_preferences", role="anon", error=True).startswith("42501"), True)
    check("client cannot write prefs directly", sql("update public.marketing_preferences set sms_phone='+12125550100'", user=r[1], error=True).startswith("42501"), True)
    check("client cannot read consent log", sql("select count(*) from public.marketing_consent_log", user=r[1], error=True).startswith("42501"), True)
    check("client cannot read user state table", sql("select count(*) from public.announcement_user_state", user=r[1], error=True).startswith("42501"), True)
    ex = create(admin, "renters", "{in_app,push}")
    eid = ex["announcement"]["id"]
    check("bad link rejected", j(sql("select public.admin_set_announcement_extras('%s', 'Go', 'https://evil.com', null)" % eid, user=admin))["status"], "invalid_link")
    ok = j(sql("select public.admin_set_announcement_extras('%s', 'See places', 'rhomeapp.io/places', null)" % eid, user=admin))
    check("extras saved", ok["announcement"]["cta_label"], "See places")
    check("support cannot set extras", sql("select public.admin_set_announcement_extras('%s')" % eid, user=support, error=True).startswith("42501"), True)
    j(sql("select public.admin_send_announcement('%s')" % eid, user=admin))
    db("update announcement_deliveries set status = case when channel='push' then 'failed' else 'sent' end where announcement_id='%s'" % eid)
    db("select public.announcement_worker_finish('%s')" % eid)
    det = j(sql("select public.admin_get_announcement('%s')" % eid, user=admin))
    check("detail has channels", len(det["by_channel"]), 2)
    rt = j(sql("select public.admin_retry_announcement_channel('%s', 'push')" % eid, user=admin))
    check("retry requeues failed push", rt["status"], "sending")
    check("retry leaves in_app sent", db("select count(*) from announcement_deliveries where announcement_id='%s' and channel='in_app' and status='sent'" % eid), db("select count(*) from announcement_deliveries where announcement_id='%s' and channel='in_app'" % eid))
    check("retry push queued", db("select count(*) from announcement_deliveries where announcement_id='%s' and channel='push' and status<>'queued'" % eid), "0")
    check("retry with nothing failed", j(sql("select public.admin_retry_announcement_channel('%s', 'in_app')" % eid, user=admin))["status"], "nothing_to_retry")
    db("insert into notifications(user_id, type, title, body, data) select user_id, 'announcement', 'T', 'B', jsonb_build_object('announcement_id', '%s') from announcement_deliveries where announcement_id='%s' and channel='in_app'" % (eid, eid))
    mine = j(sql("select public.get_my_announcements()", user=r[0]))
    check("renter sees announcement", len(mine["items"]) >= 1, True)
    j(sql("select public.set_my_announcement_state('%s', 'dismiss_card')" % eid, user=r[0]))
    m2 = [x for x in j(sql("select public.get_my_announcements()", user=r[0]))["items"] if x["id"] == eid][0]
    check("card dismissed persists", m2["card_dismissed"], True)
    check("row stays after card dismiss", m2["row_dismissed"], False)
    j(sql("select public.set_my_announcement_state('%s', 'undo_card')" % eid, user=r[0]))
    m3 = [x for x in j(sql("select public.get_my_announcements()", user=r[0]))["items"] if x["id"] == eid][0]
    check("undo restores card", m3["card_dismissed"], False)
    j(sql("select public.set_my_announcement_state('%s', 'dismiss_row')" % eid, user=r[0]))
    m4 = [x for x in j(sql("select public.get_my_announcements()", user=r[0]))["items"] if x["id"] == eid][0]
    check("row dismissed", m4["row_dismissed"], True)
    check("cannot dismiss someone else's", j(sql("select public.set_my_announcement_state('%s', 'dismiss_card')" % eid, user=h[1]))["status"], "not_found")
    check("anon cannot get announcements", sql("select public.get_my_announcements()", role="anon", error=True).startswith("42501"), True)

    # ---- stats (264000)
    j(sql("select public.set_my_announcement_state('%s', 'seen')" % eid, user=r[0]))
    j(sql("select public.set_my_announcement_state('%s', 'click')" % eid, user=r[0]))
    j(sql("select public.set_my_announcement_state('%s', 'seen')" % eid, user=r[1]))
    st = j(sql("select public.admin_get_announcement('%s')" % eid, user=admin))
    check("in-app seen counted", st["in_app_seen"], 2)
    check("in-app clicks counted", st["in_app_clicks"], 1)
    ia = [c for c in st["by_channel"] if c["channel"] == "in_app"][0]
    check("in-app channel shows seen", ia["opened"], 2)
    check("delivered not claimed", ia["delivered"], None)
    ls = j(sql("select public.admin_list_announcements(100, 0)", user=admin))
    check("list carries in-app seen", [x for x in ls["items"] if x["id"] == eid][0]["in_app_seen"], 2)
    db("update public.app_feature_flags set value='false'::jsonb where key='announcement_email_ready'")
    for aud in ('all', 'renters', 'hosts', 'self'):
        held = j(sql("select public.admin_preview_audience_count('%s')" % aud, user=admin))
        check("held email preview zero for " + aud, held["by_channel"]["email"], 0)
    p = run(psql_args() + ["-f", str(W/"supabase/migrations/rollbacks/20261230265000_announcement_sms_flag.rollback.sql")])
    check("rollback 20261230265000_announcement_sms_flag.rollback.sql", p.returncode, 0)
    if p.returncode: print(p.stderr)
    check("email flag removed by rollback", db("select count(*) from public.app_feature_flags where key='announcement_email_ready'"), "0")
    check("rollback restores email preview", j(sql("select public.admin_preview_audience_count('all')", user=admin)).get("email_ready"), None)
    check("SMS flag removed by rollback", db("select count(*) from public.app_feature_flags where key='announcement_sms_enabled'"), "0")
    p = run(psql_args() + ["-f", str(W/"supabase/migrations/rollbacks/20261230264000_announcement_stats.rollback.sql")])
    check("rollback 20261230264000_announcement_stats.rollback.sql", p.returncode, 0)
    if p.returncode: print(p.stderr)
    # rollbacks
    p = run(psql_args() + ["-f", str(W/"supabase/migrations/rollbacks/20261230263000_announcements_step2.rollback.sql")])
    check("rollback 20261230263000_announcements_step2.rollback.sql", p.returncode, 0)
    if p.returncode: print(p.stderr)
    for f in ["supabase/migrations/rollbacks/20261230262000_announcements_worker.rollback.sql",
              "supabase/migrations/rollbacks/20261230261000_announcements_rpcs.rollback.sql",
              "supabase/migrations/rollbacks/20261230260000_announcements_schema.rollback.sql"]:
        p = run(psql_args() + ["-f", str(W/f)])
        check("rollback " + f.split("/")[-1], p.returncode, 0)
    check("tables gone after rollback", db("select count(*) from pg_tables where tablename in ('announcements','announcement_deliveries','marketing_preferences')"), "0")
finally:
    run([PG/"pg_ctl","-D",T+"/data","-m","immediate","stop"])

print("RESULT passed=%d failed=%d" % (passed, failed))
