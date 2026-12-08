"""Inline \\i includes so an always-aborting test can run through execute_sql (no psql).
Usage: python3 compose_inline_test.py 72_73_boost.test_always_aborts.sql /tmp/out.sql"""
import re,sys
import os
d=os.path.dirname(os.path.abspath(__file__))+'/'
t=open(d+sys.argv[1]).read()
def body(f):
    s=open(d+f).read()
    s=re.sub(r'^\s*BEGIN;\s*$','',s,flags=re.M); s=re.sub(r'^\s*COMMIT;\s*$','',s,flags=re.M); return s
t=re.sub(r'^\\i (\S+)$',lambda m: body(m.group(1)),t,flags=re.M)
t=re.sub(r'^ROLLBACK;\s*$','',t,flags=re.M)
t=re.sub(r'^BEGIN;\s*$','',t,count=1,flags=re.M)
open(sys.argv[2],'w').write(t)
print(len(t))
