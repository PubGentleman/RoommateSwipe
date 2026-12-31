import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const pg = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin']
  .find(d => ['initdb', 'pg_ctl', 'psql'].every(b => fs.existsSync(path.join(d, b))));

describe('send_super_message on the production schema (local PostgreSQL)', () => {
  it.skipIf(!pg)('fixes listing interactions and preserves credits, opt-outs, limits and rollback', () => {
    const result = spawnSync('python3', [path.join(root, 'scripts/test-send-super-message1230.py')], {
      encoding: 'utf8', timeout: 120000, env: { ...process.env, PGBIN_OVERRIDE: pg },
    });
    const output = (result.stdout || '') + (result.stderr || '');
    expect(result.status, output).toBe(0);
    expect(output).toContain('PASS old function fails on renter listing interaction');
    expect(output).toContain('PASS new function delivers to renter who saved listing');
    expect(output).toContain('PASS rollback restores exact live definition');
    expect(output).toContain('FAIL=0');
  }, 120000);
});
