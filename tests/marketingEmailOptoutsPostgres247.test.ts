import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const pg = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin']
  .find(d => ['initdb', 'pg_ctl', 'psql'].every(b => fs.existsSync(path.join(d, b))));

describe('marketing email opt-out lookup (local PostgreSQL)', () => {
  it.skipIf(!pg)('checks normalized addresses, restricts access and rolls back', () => {
    const result = spawnSync('python3', [path.join(root, 'scripts/test-marketing-email-optouts247.py')], {
      encoding: 'utf8', timeout: 120000, env: { ...process.env, PGBIN_OVERRIDE: pg },
    });
    const output = (result.stdout || '') + (result.stderr || '');
    expect(result.status, output).toBe(0);
    expect(output).toContain('PASS opted-out address returns true');
    expect(output).toContain('PASS anon cannot check opted-out address');
    expect(output).toContain('PASS authenticated cannot check opted-out address');
    expect(output).toContain('PASS rollback removes opt-out functions and tables');
    expect(output).toContain('FAIL=0');
  }, 120000);
});
