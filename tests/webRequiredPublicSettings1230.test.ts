/**
 * Dec 30 2026: the web build fails when any required public setting is missing from the bundle.
 * Uses dummy values only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const checker = path.join(root, 'scripts', 'check-web-public-settings.mjs');
const listFile = path.join(root, 'scripts', 'required-web-public-settings.txt');

const required = fs.readFileSync(listFile, 'utf8').split(/\r?\n/)
  .map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean)
  .map((l) => { const [name, kind = 'value'] = l.split(/\s+/); return { name, kind }; });

const dummy: Record<string, string> = {};
for (const { name, kind } of required) dummy[name] = kind === 'flag' ? 'true' : 'dummy-' + name.toLowerCase() + '-value';

let tmp: string;
function makeDist(omit: string[] = []) {
  const dist = path.join(tmp, 'dist');
  fs.mkdirSync(path.join(dist, '_expo', 'static', 'js', 'web'), { recursive: true });
  const embedded = required.filter((r) => r.kind === 'value' && !omit.includes(r.name)).map((r) => JSON.stringify(dummy[r.name]));
  fs.writeFileSync(path.join(dist, '_expo', 'static', 'js', 'web', 'index-test.js'), 'var x=[' + embedded.join(',') + '];');
  fs.writeFileSync(path.join(dist, 'index.html'), '<html></html>');
  return dist;
}
function run(dist: string, envOverrides: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV };
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('EXPO_PUBLIC_') && v !== undefined) env[k] = v;
  for (const [k, v] of Object.entries({ ...dummy, ...envOverrides })) if (v !== undefined) env[k] = v;
  const r = spawnSync(process.execPath, [checker, dist], { env, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rhome-settings-')); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

describe('required public settings check for the web build', () => {
  it('lists names only, including Mapbox, and never a value', () => {
    const names = required.map((r) => r.name);
    expect(names).toContain('EXPO_PUBLIC_MAPBOX_TOKEN');
    expect(names).toContain('EXPO_PUBLIC_SUPABASE_URL');
    expect(names).toContain('EXPO_PUBLIC_SUPABASE_ANON_KEY');
    expect(names).not.toContain('EXPO_PUBLIC_GOOGLE_MAPS_API_KEY');
    const text = fs.readFileSync(listFile, 'utf8');
    expect(text).not.toMatch(/pk\.|eyJ|https?:\/\//);
  });

  it('passes when every required setting is present', () => {
    const r = run(makeDist(), {});
    expect(r.out).toContain('all ' + required.length + ' required public settings present');
    expect(r.code).toBe(0);
  });

  for (const { name } of required) {
    it('fails when ' + name + ' is missing from the build environment', () => {
      const r = run(makeDist(), { [name]: undefined });
      expect(r.code).toBe(1);
      expect(r.out).toContain(name + ' is missing from the build environment');
    });
  }

  for (const { name } of required.filter((r) => r.kind === 'value')) {
    it('fails when ' + name + ' is set but missing from the bundle', () => {
      const r = run(makeDist([name]), {});
      expect(r.code).toBe(1);
      expect(r.out).toContain(name + ' is set but its value is missing from the bundle');
      expect(r.out).not.toContain(dummy[name]);
    });
  }

  it('fails when the build output directory does not exist', () => {
    const r = run(path.join(tmp, 'nope'), {});
    expect(r.code).toBe(1);
  });

  it('scripts/build-web.sh runs the check after the export and fails on a missing Mapbox token', () => {
    const s = fs.readFileSync(path.join(root, 'scripts', 'build-web.sh'), 'utf8');
    expect(s).toContain('node scripts/check-web-public-settings.mjs dist');
    expect(s.indexOf('node scripts/check-web-public-settings.mjs dist')).toBeGreaterThan(s.indexOf('expo export'));
    expect(s).toMatch(/EXPO_PUBLIC_MAPBOX_TOKEN is unset; refusing to build/);
  });
});
