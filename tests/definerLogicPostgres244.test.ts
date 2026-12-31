import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const pg = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin']
  .find(d => ['initdb', 'pg_ctl', 'psql'].every(b => fs.existsSync(path.join(d, b))));

describe('CTO-244 definer logic fixes on the production schema (local PostgreSQL)', () => {
  it.skipIf(!pg)('rejects the unsafe calls, keeps the normal signed-in flows, and rolls back and reapplies', () => {
    const result = spawnSync('python3', [path.join(root, 'scripts/test-definer-logic244.py')], {
      encoding: 'utf8', timeout: 120000, env: { ...process.env, PGBIN_OVERRIDE: pg },
    });
    const output = (result.stdout || '') + (result.stderr || '');
    expect(result.status, output).toBe(0);
    expect(output).toContain('PASS new join rejects signed-out anon caller');
    expect(output).toContain('PASS new vote rejects caller passing another member\'s id');
    expect(output).toContain('PASS second helpful vote by same user does not count');
    expect(output).toContain('FAIL=0');
  }, 120000);
});
