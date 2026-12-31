#!/usr/bin/env python3
"""Local-only PostgreSQL test for the CTO-244 logic fixes. Never connects to production."""
import json, os, pathlib, subprocess, tempfile, hashlib

W = pathlib.Path(__file__).resolve().parent.parent
PG = pathlib.Path(os.environ.get("PGBIN_OVERRIDE") or "/usr/lib/postgresql/17/bin")
M = W / "supabase/migrations"
MIGS = [
    (M / "20261230240000_join_preformed_group_by_code_require_auth.sql", M / "rollbacks/20261230240000_join_preformed_group_by_code_require_auth.rollback.sql"),
    (M / "20261230241000_pi_vote_on_replacement_bind_voter.sql", M / "rollbacks/20261230241000_pi_vote_on_replacement_bind_voter.rollback.sql"),
    (M / "20261230242000_host_review_helpful_one_vote_per_user.sql", M / "rollbacks/20261230242000_host_review_helpful_one_vote_per_user.rollback.sql"),
]
T = tempfile.mkdtemp(prefix="definer-logic-244-", dir="/tmp")
PORT = "55444"
passed = failed = 0

def run(args, **kw):
    return subprocess.run([str(a) for a in args], text=True, capture_output=True, **kw)

def sql(query, user=None, role="authenticated", error=False):
    pre = ""
    if user is not None:
        claims = {"role": role}
        if user:
            claims["sub"] = user
            claims["aud"] = "authenticated"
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

def user(role="renter"):
    uid = db("select gen_random_uuid()")
    db(f"insert into auth.users(id) values ('{uid}'); insert into public.users(id,email,role,display_name) values ('{uid}','{uid}@example.test','{role}','User {uid[:4]}'); insert into public.profiles(user_id) values ('{uid}');")
    return uid

def sec(fn):
    return db(f"select pg_get_userbyid(proowner)||'|'||coalesce(proacl::text,'')||'|'||prosecdef||'|'||coalesce(proconfig::text,'')||'|'||pg_get_function_result(oid) from pg_proc where proname='{fn}' and pronamespace='public'::regnamespace")

def md5(fn):
    return db(f"select md5(pg_get_functiondef(p.oid)) from pg_proc p where proname='{fn}' and pronamespace='public'::regnamespace")

def jload(s):
    return json.loads(s) if s else None

try:
    p = run([PG/"initdb","-D",T+"/data","-U","postgres","-A","trust","--no-locale","-E","UTF8"])
    if p.returncode: raise RuntimeError(p.stderr)
    p = run([PG/"pg_ctl","-D",T+"/data","-l",T+"/log","-o",f"-k {T} -p {PORT} -c listen_addresses='' -c fsync=off","-w","start"])
    if p.returncode: raise RuntimeError(p.stderr)

    db((W/"tests/fixtures/sweep1230ProductionSchema.sql").read_text())
    db((W/"tests/fixtures/definerLogic244ProductionSchema.sql").read_text())
    # Production default privileges: new public tables are granted to anon and authenticated.
    db("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;")
    for _, rb in MIGS:
        db(rb.read_text())
    # Production ACLs (CREATE gives PUBLIC execute by default; production revokes PUBLIC on some).
    db("""REVOKE ALL ON FUNCTION public.join_preformed_group_by_code(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_preformed_group_by_code(text,text) TO postgres, anon, authenticated, service_role, PUBLIC;
REVOKE ALL ON FUNCTION public.pi_vote_on_replacement(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid,uuid,uuid,text) TO postgres, anon, authenticated, service_role, PUBLIC;""")

    live_md5 = {
        "join_preformed_group_by_code": "4c1cf890114516a5edece85a8569e0c5",
        "pi_vote_on_replacement": "570a0839b2363307d1a7dab9af1d3246",
        "increment_host_review_helpful": "73d5f7691f32786b599d1310328c518b",
    }
    for fn, h in live_md5.items():
        check(f"fixture starts from the live {fn} definition", md5(fn), h)
    sec_before = {fn: sec(fn) for fn in live_md5}

    # ---------- join_preformed_group_by_code ----------
    lead = user()
    def preformed(code, size=3, pending=True):
        g = db(f"insert into public.preformed_groups(name,group_lead_id,group_size,status,invite_code) values ('G','{lead}',{size},'forming','{code}') returning id")
        db(f"insert into public.preformed_group_members(preformed_group_id,user_id,name,status) values ('{g}','{lead}','Lead','joined')")
        if pending:
            db(f"insert into public.preformed_group_members(preformed_group_id,user_id,name,status) values ('{g}',null,'Invited','invited')")
        return g
    G1 = preformed("JOIN01")
    def join(uid, code, role="authenticated", name="Joiner"):
        return jload(sql(f"select public.join_preformed_group_by_code('{code}','{name}')", user=uid, role=role))
    def members(g):
        return db(f"select coalesce(string_agg(coalesce(user_id::text,'null')||':'||status, ',' order by status, user_id), '') from public.preformed_group_members where preformed_group_id='{g}'")

    before = members(G1)
    old = join("", "JOIN01", role="anon")
    check("old join accepts a signed-out caller (bug)", old.get("success"), True)
    check("old join writes a null-user member (bug)", "null:joined" in members(G1), True)
    db(f"delete from public.preformed_group_members where preformed_group_id='{G1}' and user_id is null and status='joined'; update public.preformed_group_members set user_id=null, status='invited' where preformed_group_id='{G1}' and status='joined' and user_id is null;")
    # reset group to original state
    db(f"delete from public.preformed_group_members where preformed_group_id='{G1}'; insert into public.preformed_group_members(preformed_group_id,user_id,name,status) values ('{G1}','{lead}','Lead','joined'), ('{G1}',null,'Invited','invited');")

    db(MIGS[0][0].read_text())
    before = members(G1)
    r = join("", "JOIN01", role="anon")
    check("new join rejects signed-out anon caller", r, {"success": False, "message": "Authentication required"})
    r = join("", "JOIN01", role="authenticated")
    check("new join rejects authenticated role without a user id", r, {"success": False, "message": "Authentication required"})
    check("rejected signed-out join writes nothing", members(G1), before)
    check("rejected signed-out join leaves invited slot open", db(f"select count(*) from public.preformed_group_members where preformed_group_id='{G1}' and user_id is null and status='invited'"), "1")

    A = user()
    r = join(A, "JOIN01")
    check("signed-in user joins by valid code", r, {"success": True, "group_id": G1})
    check("signed-in join claims the invited slot", db(f"select status from public.preformed_group_members where preformed_group_id='{G1}' and user_id='{A}'"), "joined")
    check("signed-in join updates the profile", db(f"select apartment_search_type from public.profiles where user_id='{A}'"), "have_group")
    r = join(A, "join01")
    check("existing member joining again still succeeds", r, {"success": True, "group_id": G1})
    B = user()
    r = join(B, "JOIN01")
    check("second signed-in user joins (insert path)", r, {"success": True, "group_id": G1})
    check("group becomes ready when full", db(f"select status from public.preformed_groups where id='{G1}'"), "ready")
    check("unknown code still returns Group not found", join(user(), "NOPE99"), {"success": False, "message": "Group not found"})
    check("join keeps owner, ACL, security definer, search_path and return type", sec("join_preformed_group_by_code"), sec_before["join_preformed_group_by_code"])
    check("join has one overload", db("select count(*) from pg_proc where proname='join_preformed_group_by_code'"), "1")

    db(MIGS[0][1].read_text())
    check("join rollback restores exact live definition", md5("join_preformed_group_by_code"), live_md5["join_preformed_group_by_code"])
    check("join rollback keeps security settings", sec("join_preformed_group_by_code"), sec_before["join_preformed_group_by_code"])
    db(MIGS[0][0].read_text())
    check("join reapply rejects signed-out caller again", join("", "JOIN01", role="anon"), {"success": False, "message": "Authentication required"})

    # ---------- pi_vote_on_replacement ----------
    def pigroup(n_members=3):
        g = db("insert into public.pi_auto_groups(status,max_members) values ('awaiting_replacement_vote',4) returning id")
        ms = []
        for i in range(n_members):
            u = user()
            db(f"insert into public.pi_auto_group_members(group_id,user_id,status,is_replacement) values ('{g}','{u}','accepted',false)")
            ms.append(u)
        rep = user()
        rid = db(f"insert into public.pi_auto_group_members(group_id,user_id,status,is_replacement) values ('{g}','{rep}','pending',true) returning id")
        return g, ms, rid
    def vote(caller, g, rid, voter, v="approve", role="authenticated"):
        voter_sql = "null" if voter is None else f"'{voter}'"
        return jload(sql(f"select public.pi_vote_on_replacement('{g}','{rid}',{voter_sql},'{v}')", user=caller, role=role))
    def votes(rid):
        return db(f"select replacement_approved_by::text||'|'||replacement_passed_by::text||'|'||status from public.pi_auto_group_members where id='{rid}'")

    g, ms, rid = pigroup()
    old = vote("", g, rid, ms[0], role="anon")
    check("old vote lets a signed-out caller vote as a member (bug)", old, {"result": "voted"})
    check("old vote records the impersonated member (bug)", votes(rid).startswith(json.dumps([ms[0]])), True)

    db(MIGS[1][0].read_text())
    g, ms, rid = pigroup()
    start = votes(rid)
    check("new vote rejects signed-out caller", vote("", g, rid, ms[0], role="anon"), {"result": "error", "message": "Authentication required"})
    check("new vote rejects caller passing another member's id", vote(ms[1], g, rid, ms[0]), {"result": "error", "message": "Voter must be the signed-in user"})
    outsider = user()
    check("new vote rejects signed-in non-member", vote(outsider, g, rid, outsider), {"result": "error", "message": "Not an accepted group member"})
    check("new vote rejects non-member impersonating a member", vote(outsider, g, rid, ms[0]), {"result": "error", "message": "Voter must be the signed-in user"})
    check("rejected votes change nothing", votes(rid), start)
    check("member voting with own id works", vote(ms[0], g, rid, ms[0]), {"result": "voted"})
    check("member vote is recorded under auth.uid()", votes(rid).startswith(json.dumps([ms[0]])), True)
    check("member voting with null voter id votes as self", vote(ms[1], g, rid, None, "pass"), {"result": "voted"})
    check("null voter id records auth.uid()", json.dumps([ms[1]]) in votes(rid).split("|")[1], True)
    check("repeat vote by same member is not double counted", (vote(ms[0], g, rid, ms[0]), votes(rid).split("|")[0]), ({"result": "voted"}, json.dumps([ms[0]])))
    check("majority approval still approves", vote(ms[2], g, rid, ms[2]), {"result": "approved"})
    check("approved group moves to pending_acceptance", db(f"select status from public.pi_auto_groups where id='{g}'"), "pending_acceptance")
    g2, ms2, rid2 = pigroup()
    vote(ms2[0], g2, rid2, ms2[0], "pass")
    check("majority pass still rejects", vote(ms2[1], g2, rid2, ms2[1], "pass"), {"result": "rejected"})
    check("invalid vote still rejected", vote(ms2[2], g2, rid2, ms2[2], "maybe"), {"result": "error", "message": "Invalid vote"})
    # replacement candidate cannot vote
    g3, ms3, rid3 = pigroup()
    rep3 = db(f"select user_id from public.pi_auto_group_members where id='{rid3}'")
    check("pending replacement cannot vote on itself", vote(rep3, g3, rid3, rep3), {"result": "error", "message": "Not an accepted group member"})
    check("vote keeps owner, ACL, security definer, search_path and return type", sec("pi_vote_on_replacement"), sec_before["pi_vote_on_replacement"])
    check("vote signature unchanged", db("select pg_get_function_identity_arguments(oid) from pg_proc where proname='pi_vote_on_replacement'"), "p_group_id uuid, p_replacement_member_id uuid, p_voter_id uuid, p_vote text")

    db(MIGS[1][1].read_text())
    check("vote rollback restores exact live definition", md5("pi_vote_on_replacement"), live_md5["pi_vote_on_replacement"])
    check("vote rollback keeps security settings", sec("pi_vote_on_replacement"), sec_before["pi_vote_on_replacement"])
    db(MIGS[1][0].read_text())
    g4, ms4, rid4 = pigroup()
    check("vote reapply rejects impersonation again", vote(ms4[1], g4, rid4, ms4[0]), {"result": "error", "message": "Voter must be the signed-in user"})

    # ---------- increment_host_review_helpful ----------
    H = user("host")
    RV = user()
    REV = db(f"insert into public.host_reviews(host_id,reviewer_id,rating,review_text) values ('{H}','{RV}',5,'Great host') returning id")
    def helpful(uid, rid=None, role="authenticated"):
        sql(f"select public.increment_host_review_helpful('{rid or REV}')", user=uid, role=role)
        return "void"
    def count(rid=None):
        return db(f"select helpful_count from public.host_reviews where id='{rid or REV}'")

    V1 = user()
    helpful(V1); helpful(V1)
    check("old helpful counts the same user twice (bug)", count(), "2")
    helpful(RV)
    check("old helpful counts the reviewer's own vote (bug)", count(), "3")
    helpful("", role="anon")
    check("old helpful counts a signed-out vote (bug)", count(), "4")
    db(f"update public.host_reviews set helpful_count=0 where id='{REV}'")

    db(MIGS[2][0].read_text())
    check("votes table exists with RLS enabled", db("select relrowsecurity from pg_class where oid='public.host_review_helpful_votes'::regclass"), "t")
    check("votes table has no policies", db("select count(*) from pg_policies where schemaname='public' and tablename='host_review_helpful_votes'"), "0")
    check("votes table primary key is (review_id,user_id)", db("select pg_get_constraintdef(oid) from pg_constraint where conrelid='public.host_review_helpful_votes'::regclass and contype='p'"), "PRIMARY KEY (review_id, user_id)")
    check("first helpful vote counts", (helpful(V1), count()), ("void", "1"))
    check("second helpful vote by same user does not count", (helpful(V1), count()), ("void", "1"))
    V2 = user()
    check("another user's first vote counts", (helpful(V2), count()), ("void", "2"))
    check("reviewer voting on own review does not count", (helpful(RV), count()), ("void", "2"))
    check("signed-out helpful vote does not count", (helpful("", role="anon"), count()), ("void", "2"))
    check("reviewed host can vote helpful on a review about them", (helpful(H), count()), ("void", "3"))
    check("vote rows recorded once per user", db(f"select count(*) from public.host_review_helpful_votes where review_id='{REV}'"), "3")
    check("unknown review id is a no-op", (helpful(V1, "00000000-0000-0000-0000-000000000001"), count()), ("void", "3"))
    check("votes table ACL is only postgres and service_role", db("select relacl::text from pg_class where oid='public.host_review_helpful_votes'::regclass"), "{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}")
    check("anon has no privilege on votes table", db("select has_table_privilege('anon','public.host_review_helpful_votes','SELECT') or has_table_privilege('anon','public.host_review_helpful_votes','INSERT')"), "f")
    check("authenticated has no privilege on votes table", db("select has_table_privilege('authenticated','public.host_review_helpful_votes','SELECT') or has_table_privilege('authenticated','public.host_review_helpful_votes','INSERT')"), "f")
    check("authenticated cannot read votes table directly", sql("select count(*) from public.host_review_helpful_votes", user=V1, error=True).startswith("42501"), True)
    check("anon cannot read votes table directly", sql("select count(*) from public.host_review_helpful_votes", user="", role="anon", error=True).startswith("42501"), True)
    ins = sql(f"insert into public.host_review_helpful_votes(review_id,user_id) values ('{REV}','{V1}')", user=V2, error=True)
    check("authenticated cannot insert votes directly", ins.startswith("42501"), True)
    check("helpful keeps owner, ACL, security definer, search_path and void return", sec("increment_host_review_helpful"), sec_before["increment_host_review_helpful"])

    db(MIGS[2][1].read_text())
    check("helpful rollback restores exact live definition", md5("increment_host_review_helpful"), live_md5["increment_host_review_helpful"])
    check("helpful rollback drops the votes table", db("select count(*) from pg_class where relname='host_review_helpful_votes'"), "0")
    check("helpful rollback keeps security settings", sec("increment_host_review_helpful"), sec_before["increment_host_review_helpful"])
    db(MIGS[2][0].read_text())
    # Rollback drops the votes table, so earlier votes are forgotten after a rollback; new votes are tracked again.
    c0 = int(count())
    check("helpful reapply counts a first vote again", (helpful(V1), count()), ("void", str(c0 + 1)))
    check("helpful reapply blocks repeat vote again", (helpful(V1), count()), ("void", str(c0 + 1)))
    db(MIGS[2][0].read_text())
    check("helpful migration can run twice and keeps recorded votes", (helpful(V1), count()), ("void", str(c0 + 1)))
    check("helpful migration rerun keeps the votes table rows", db(f"select count(*) from public.host_review_helpful_votes where review_id='{REV}'"), "1")

finally:
    run([PG/"pg_ctl","-D",T+"/data","-m","immediate","stop"])

print(f"PASS={passed} FAIL={failed}")
raise SystemExit(1 if failed else 0)
