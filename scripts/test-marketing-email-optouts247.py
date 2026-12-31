#!/usr/bin/env python3
"""Local-only PostgreSQL tests for marketing email opt-outs. Never connects to production."""
import os, pathlib, subprocess, tempfile, shutil, sys

W = pathlib.Path(__file__).resolve().parent.parent
PG = pathlib.Path(os.environ.get("PGBIN_OVERRIDE") or "/usr/lib/postgresql/17/bin")
MIG = W / "supabase/migrations/20261230244000_marketing_email_optouts.sql"
RB = W / "supabase/migrations/rollbacks/20261230244000_marketing_email_optouts.rollback.sql"
T = tempfile.mkdtemp(prefix="invite-optout-247-", dir="/tmp")
PORT = "55447"
passed = failed = 0

def run(args, **kw):
    return subprocess.run([str(a) for a in args], text=True, capture_output=True, **kw)

def query(q, role=None):
    pre = "set role %s;\n" % role if role else ""
    return run([PG/"psql", "-X", "-h", T, "-p", PORT, "-U", "postgres", "-d", "postgres",
                "-q", "-At", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], input=pre + q)

def db(q, role=None):
    p = query(q, role)
    if p.returncode:
        raise RuntimeError(p.stderr)
    return p.stdout.strip()

def check(name, actual, expected):
    global passed, failed
    if actual == expected:
        passed += 1
        print("PASS", name)
    else:
        failed += 1
        print("FAIL %s: expected [%s] got [%s]" % (name, expected, actual))

def denied(name, q, role):
    p = query(q, role)
    check(name, "42501" if p.returncode and "42501" in p.stderr else "exit %s" % p.returncode, "42501")

def lookup(email):
    literal = "null" if email is None else "'" + email.replace("'", "''") + "'"
    return db("select public.is_marketing_email_opted_out(%s);" % literal, "service_role")

SIG = "'public.is_marketing_email_opted_out(text)'::regprocedure"
try:
    p = run([PG/"initdb", "-D", T+"/data", "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"])
    if p.returncode: raise RuntimeError(p.stderr)
    p = run([PG/"pg_ctl", "-D", T+"/data", "-l", T+"/log", "-o",
             f"-k {T} -p {PORT} -c listen_addresses='' -c fsync=off", "-w", "start"])
    if p.returncode: raise RuntimeError(p.stderr)

    db("""create role anon; create role authenticated; create role service_role bypassrls;
          create role optout_unprivileged;
          alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;""")
    db(MIG.read_text())
    check("function signature and security",
          db("select pg_get_function_result(oid)||'|'||proname||'|'||pg_get_function_arguments(oid)||'|'||prosecdef::text||'|'||array_to_string(proconfig, ',') from pg_proc where oid = " + SIG),
          'boolean|is_marketing_email_opted_out|email text|true|search_path=""')

    db("select public.invite_optout(E'  Person+Tag@Example.COM \\n');", "anon")
    check("opted-out address returns true", lookup("person+tag@example.com"), "t")
    check("address that did not opt out returns false", lookup("other@example.com"), "f")
    check("null address returns false", lookup(None), "f")
    check("uppercase address matches", lookup("PERSON+TAG@EXAMPLE.COM"), "t")
    check("surrounding whitespace is ignored", lookup(" \t\n Person+Tag@EXAMPLE.com \r\n "), "t")
    check("surrounding unicode whitespace is ignored", lookup("\u00a0Person+Tag@example.com\u00a0"), "t")
    check("hashed lookup matches stored HMAC",
          db("select email_hmac = encode(extensions.hmac(convert_to('email:person+tag@example.com','UTF8'), (select secret from private.marketing_email_optout_key), 'sha256'), 'hex') from public.marketing_email_optouts"), "t")

    for role in ["anon", "authenticated", "optout_unprivileged"]:
        denied(role + " cannot check opted-out address", "select public.is_marketing_email_opted_out('person+tag@example.com');", role)
        denied(role + " cannot use named email argument", "select public.is_marketing_email_opted_out(email => 'other@example.com');", role)
    check("service_role can use named email argument",
          db("select public.is_marketing_email_opted_out(email => 'person+tag@example.com');", "service_role"), "t")

    db(RB.read_text())
    check("rollback removes opt-out functions and tables",
          db("select to_regprocedure('public.is_marketing_email_opted_out(text)') is null and to_regprocedure('public.invite_optout(text)') is null and to_regclass('public.marketing_email_optouts') is null and to_regclass('private.marketing_email_optout_key') is null"), "t")
    db(MIG.read_text())
    check("migration can be reapplied after rollback", lookup("person+tag@example.com"), "f")
finally:
    run([PG/"pg_ctl", "-D", T+"/data", "-m", "immediate", "-w", "stop"])
    shutil.rmtree(T, ignore_errors=True)

print("PASS=%d FAIL=%d" % (passed, failed))
sys.exit(1 if failed else 0)
