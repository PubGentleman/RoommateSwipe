#!/usr/bin/env python3
"""Local-only PostgreSQL test for the send_super_message interaction_type fix. Never connects to production."""
import json, os, pathlib, subprocess, tempfile, shutil, sys

W = pathlib.Path(__file__).resolve().parent.parent
PG = pathlib.Path(os.environ.get("PGBIN_OVERRIDE") or "/usr/lib/postgresql/17/bin")
MIG = W / "supabase/migrations/20261230210000_fix_send_super_message_interaction_type.sql"
RB = W / "supabase/migrations/rollbacks/20261230210000_fix_send_super_message_interaction_type.rollback.sql"
T = tempfile.mkdtemp(prefix="send-super-1230-", dir="/tmp")
PORT = "55443"
passed = failed = 0

def run(args, **kw):
    return subprocess.run([str(a) for a in args], text=True, capture_output=True, **kw)

def sql(query, user=None, role="authenticated", error=False):
    pre = ""
    if user is not None:
        claims = {"role": role}
        if user:
            claims["sub"] = user
        pre = "SET ROLE %s; SELECT set_config('request.jwt.claims', '%s', false);\n" % (role, json.dumps(claims))
    p = run([PG / "psql", "-X", "-h", T, "-p", PORT, "-U", "postgres", "-d", "postgres",
             "-q", "-At", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], input=pre + query)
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

def user(role="renter", interaction=None, listing=None, accept=True, opened=False, new=False):
    uid = db("select gen_random_uuid()")
    db(f"""insert into auth.users(id) values ('{uid}');
      insert into public.users(id,email,role,accept_super_messages,open_to_host_messages,created_at)
      values ('{uid}','{uid}@example.test','{role}',{str(accept).lower()},{str(opened).lower()},
      now() - interval '{'1 hour' if new else '10 days'}');""")
    if interaction:
        db(f"insert into public.listing_interactions(user_id,listing_id,interaction_type) values ('{uid}','{listing or L}','{interaction}')")
    return uid

def listing(host):
    return db(f"insert into public.listings(host_id,title,rent) values ('{host}','Room',1000) returning id")

def group(member):
    g = db(f"insert into public.groups(name,created_by,is_visible_to_hosts) values ('Group','{member}',false) returning id")
    db(f"insert into public.group_members(group_id,user_id) values ('{g}','{member}')")
    return g

def val(x):
    return "NULL" if x is None else "'" + str(x).replace("'", "''") + "'"

def call(sender, recipient=None, g=None, l="default", role="authenticated", error=False):
    if l == "default":
        l = L
    q = f"select public.send_super_message({val(recipient)},{val(g)},{val(l)},'Hello');"
    out = sql(q, user=sender, role=role, error=error)
    if error:
        return out
    return json.loads(out)

def outcome(r):
    return r.get("code") or r.get("status")

def host(plan="pro"):
    h = user("host")
    db(f"update public.users set host_plan={val(plan)} where id='{h}'")
    return h, listing(h)

def flags(charging):
    db(f"update public.app_feature_flags set value='{'true' if charging else 'false'}'::jsonb where key='super_message_charging_enabled'")

def balance(h, pack=2):
    db(f"""insert into public.super_message_credit_balances(user_id,pack_credits,weekly_used,weekly_period_start)
      values ('{h}',{pack},0,date_trunc('week',now() at time zone 'America/New_York') at time zone 'America/New_York')""")

def credits(h):
    return db(f"select pack_credits||','||weekly_used from public.super_message_credit_balances where user_id='{h}'")

def ledger(h):
    return db(f"select coalesce(string_agg(bucket||':'||reason||':'||delta, ',' order by delta),'') from public.super_message_credit_ledger where user_id='{h}'")

def security():
    return db("""select pg_get_userbyid(proowner)||'|'||coalesce(proacl::text,'')||'|'||prosecdef||'|'||coalesce(proconfig::text,'')
      from pg_proc where proname='send_super_message' and pronamespace='public'::regnamespace""")

def definition_md5():
    return db("select md5(pg_get_functiondef('public.send_super_message'::regproc))")

def totals():
    return db("""select (select count(*) from public.super_messages)||','||(select count(*) from public.notifications)||','||
      (select count(*) from public.super_message_credit_balances)||','||(select count(*) from public.super_message_credit_ledger)""")

try:
    p = run([PG/"initdb","-D",T+"/data","-U","postgres","-A","trust","--no-locale","-E","UTF8"])
    if p.returncode: raise RuntimeError(p.stderr)
    p = run([PG/"pg_ctl","-D",T+"/data","-l",T+"/log","-o",f"-k {T} -p {PORT} -c listen_addresses='' -c fsync=off","-w","start"])
    if p.returncode: raise RuntimeError(p.stderr)

    db((W/"tests/fixtures/sweep1230ProductionSchema.sql").read_text())
    db(RB.read_text())
    sig = "public.send_super_message(uuid,uuid,uuid,text)"
    db(f"REVOKE ALL ON FUNCTION {sig} FROM PUBLIC; GRANT EXECUTE ON FUNCTION {sig} TO postgres, anon, authenticated, service_role;")
    db("""insert into public.app_feature_flags(key,category,value_type,value,label) values
      ('super_message_enabled','kill_switch','boolean','true','Enabled'),
      ('super_message_charging_enabled','monetization','boolean','false','Charging')""")
    original_security = security()
    original_md5 = definition_md5()
    check("original function is the saved live definition", original_md5, "6609c5f223cb056baf2b298b35b8e203")
    check("fixture has no listing_interactions.action", db("select count(*) from information_schema.columns where table_schema='public' and table_name='listing_interactions' and column_name='action'"), "0")

    H, L = host()
    H2, L2 = host()
    R = user(interaction="save", listing=L)
    G = group(R)
    err = "42703: column li.action does not exist"
    initial = totals()
    check("old function fails on renter listing interaction", call(H,R,error=True), err)
    check("old function fails on group listing interaction", call(H,g=G,error=True), err)
    check("old function failure writes nothing", totals(), initial)

    db(MIG.read_text())
    check("migration installs the fixed definition", definition_md5(), "8d1d2a8543bb1aef94206ff0f036fca5")
    check("migration preserves owner, grants and security", security(), original_security)
    result = call(H,R)
    check("new function delivers to renter who saved listing", outcome(result), "delivered")
    check("charging off records free_beta", result.get("credit_source"), "free_beta")
    check("delivered message notifies renter", db(f"select count(*) from public.notifications where user_id='{R}' and type='super_message'"), "1")
    check("new function delivers to group with saved listing", outcome(call(H,g=G)), "delivered")
    check("group member receives notification", db(f"select count(*) from public.notifications where user_id='{R}' and type='super_message'"), "2")

    for typ in ["view","view_long","save","unsave","inquiry","share","phone_call","apply","hide","report"]:
        h, l = host()
        r = user(interaction=typ, listing=l)
        r2 = user(interaction=typ, listing=l)
        g = group(r2)
        expected = "delivered" if typ in ("save","inquiry") else "not_eligible"
        check("renter interaction " + typ, outcome(call(h,r,l=l)), expected)
        check("group interaction " + typ, outcome(call(h,g=g,l=l)), expected)

    other = user(interaction="save", listing=L2)
    check("interaction on another host's listing is not eligible", outcome(call(H,other)), "not_eligible")
    agent = user("host")
    db(f"update public.listings set assigned_agent_id='{agent}' where id='{L2}'")
    check("assigned agent can reach renter who saved listing", outcome(call(agent,other,l=L2)), "delivered")
    card = user()
    db(f"insert into public.interest_cards(sender_id,recipient_id,listing_id,action) values ('{card}','{H}','{L}','like')")
    check("interest card like still delivers", outcome(call(H,card)), "delivered")
    opened = user(opened=True)
    check("renter open to host messages still receives", outcome(call(H,opened)), "delivered")
    check("unauthenticated call returns unauthenticated", outcome(call("",R,role="anon")), "unauthenticated")
    check("no overload created", db("select count(*) from pg_proc where proname='send_super_message'"), "1")

    # Charging is OFF by default in production.
    h,l = host("free")
    balance(h,0)
    before = db(f"select to_jsonb(b) from public.super_message_credit_balances b where user_id='{h}'")
    r = user(interaction="inquiry", listing=l)
    res = call(h,r,l=l)
    check("charging off delivers without credits", (outcome(res),res.get("credit_source")), ("delivered","free_beta"))
    opt = user(interaction="save", listing=l, accept=False)
    res = call(h,opt,l=l)
    check("opted-out renter is not delivered", (outcome(res),res.get("delivered")), ("undelivered",False))
    check("opted-out renter receives no notification", db(f"select count(*) from public.notifications where user_id='{opt}'"), "0")
    check("opt-out is recorded with credit returned", db(f"select status||','||credit_returned from public.super_messages where recipient_user_id='{opt}'"), "undelivered,true")
    blocked=user(interaction="save",listing=l)
    db(f"insert into public.blocked_users(blocker_id,blocked_id) values ('{blocked}','{h}')")
    blocked_res=call(h,blocked,l=l)
    check("blocked recipient response matches opt-out", (outcome(blocked_res),blocked_res.get("message")), (outcome(res),res.get("message")))
    gr = user(interaction="save", listing=l, accept=False)
    check("opted-out group member is not delivered", outcome(call(h,g=group(gr),l=l)), "undelivered")
    check("charging off leaves balance unchanged", db(f"select to_jsonb(b) from public.super_message_credit_balances b where user_id='{h}'"), before)
    check("charging off writes no ledger entries", ledger(h), "")

    # Daily cap, America/New_York midnight.
    h,l = host()
    for i in range(5):
        res = call(h,user(interaction="save",listing=l),l=l)
        check(f"daily message {i+1} delivered", (outcome(res),res.get("daily_used")), ("delivered",i+1))
    sixth=user(interaction="save",listing=l)
    res=call(h,sixth,l=l)
    check("sixth daily message refused", (outcome(res),res.get("daily_limit")), ("daily_limit",5))
    check("daily refusal writes no message", db(f"select count(*) from public.super_messages where sender_id='{h}'"), "5")
    db(f"update public.super_messages set created_at=(date_trunc('day',now() at time zone 'America/New_York') at time zone 'America/New_York') - interval '1 second' where sender_id='{h}'")
    check("previous day's messages do not count", outcome(call(h,sixth,l=l)), "delivered")
    check("duplicate waiting for reply refused", outcome(call(h,sixth,l=l)), "already_sent")
    nh=user("host",new=True)
    nl=listing(nh)
    for i in range(2):
        check(f"new account message {i+1} delivered", outcome(call(nh,user(interaction="save",listing=nl),l=nl)), "delivered")
    res=call(nh,user(interaction="save",listing=nl),l=nl)
    check("new account third message refused", (outcome(res),res.get("daily_limit")), ("daily_limit",2))

    # The paid path remains unchanged when charging is enabled; exercise it locally only.
    flags(True)
    h,l=host("starter")
    balance(h,1)
    res=call(h,user(interaction="save",listing=l),l=l)
    check("charging on deducts weekly credit first", (outcome(res),res.get("credit_source"),credits(h)), ("delivered","weekly","1,1"))
    check("weekly debit ledger", ledger(h), "weekly:send:-1")
    db(f"update public.super_message_credit_balances set weekly_used=3 where user_id='{h}'")
    res=call(h,user(interaction="inquiry",listing=l),l=l)
    check("charging on then deducts pack credit", (outcome(res),res.get("credit_source"),credits(h)), ("delivered","pack","0,3"))
    before=totals()
    res=call(h,user(interaction="save",listing=l),l=l)
    check("out of credits refused", outcome(res), "out_of_credits")
    check("out of credits writes nothing", totals(), before)

    for plan, expected_bucket in [("starter","weekly"),("free","pack")]:
        h,l=host(plan)
        balance(h,2)
        opt=user(interaction="save",listing=l,accept=False)
        res=call(h,opt,l=l)
        check(f"charging on opt-out ({expected_bucket}) is undelivered", (outcome(res),res.get("credit_returned")), ("undelivered",True))
        check(f"charging on opt-out ({expected_bucket}) preserves balance", credits(h), "2,0")
        check(f"charging on opt-out ({expected_bucket}) records debit and return", ledger(h), f"{expected_bucket}:send:-1,{expected_bucket}:return:1")
        check(f"charging on opt-out ({expected_bucket}) sends no notification", db(f"select count(*) from public.notifications where user_id='{opt}'"), "0")

    h,l=host("free")
    balance(h,0)
    flags(False)
    check("charging off still delivers to host without credits", outcome(call(h,user(interaction="save",listing=l),l=l)), "delivered")

    fixed_md5=definition_md5()
    snapshot=totals()
    db(RB.read_text())
    check("rollback restores exact live definition", definition_md5(), original_md5)
    check("rollback preserves owner, grants and security", security(), original_security)
    check("rollback preserves data", totals(), snapshot)
    check("rollback restores original error", call(H,user(interaction="save",listing=L),error=True), err)
    db(MIG.read_text())
    check("reapply installs fixed definition", definition_md5(), fixed_md5)
    check("reapply delivers", outcome(call(H,user(interaction="inquiry",listing=L))), "delivered")
except Exception as e:
    failed += 1
    print("FAIL unexpected:",e)
finally:
    run([PG/"pg_ctl","-D",T+"/data","-m","immediate","-w","stop"])
    shutil.rmtree(T,ignore_errors=True)

print(f"PASS={passed} FAIL={failed}")
sys.exit(1 if failed else 0)
