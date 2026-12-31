import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const pg = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin']
  .find(d => ['initdb', 'pg_ctl', 'psql'].every(b => fs.existsSync(path.join(d, b))));

describe('host deck message preferences on the production schema (local PostgreSQL)', () => {
  it.skipIf(!pg)('returns preferences to hosts, refuses renters, and rolls back', () => {
    const result = spawnSync('bash', [path.join(root, 'scripts/test-host-deck-message-prefs242.sh')], {
      encoding: 'utf8', timeout: 60000, env: { ...process.env, PGBIN_OVERRIDE: pg },
    });
    const output = (result.stdout || '') + (result.stderr || '');
    expect(result.status, output).toBe(0);
    expect(output).toContain('PASS host sees open renter');
    expect(output).toContain('PASS listing interaction save -> 1 row(s)');
    expect(output).toContain('PASS renter denied');
    expect(output).toContain('FAIL=0');
  }, 60000);
});
