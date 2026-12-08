"""Inline `\\i file.sql` lines (drafts without their BEGIN/COMMIT) so an always-aborting test runs through execute_sql.
Usage: python3 fixlist_compose_test.py 80_swipe_record_and_undo.test_always_aborts.sql /tmp/out.sql"""
import os, re, sys
d = os.path.dirname(os.path.abspath(__file__)) + '/'
def body(f):
    s = open(d + f).read()
    s = re.sub(r'^\s*BEGIN;\s*$', '', s, flags=re.M)
    s = re.sub(r'^\s*COMMIT;\s*$', '', s, flags=re.M)
    return s
t = open(d + sys.argv[1]).read()
t = re.sub(r'^\\i (\S+)\s*$', lambda m: body(m.group(1)), t, flags=re.M)
open(sys.argv[2], 'w').write(t)
print(len(t))
