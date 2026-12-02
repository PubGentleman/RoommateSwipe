import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseVersion, compareVersions, isBelowMinVersion, buildClientInfo } from '../utils/appVersion';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('version compare', () => {
  it.each([
    ['1.0.3', '1.0.3', 0], ['1.0.2', '1.0.3', -1], ['1.1', '1.0.9', 1], ['2', '1.99.99', 1],
    ['1.0', '1.0.0', 0], ['v1.2.0', '1.2', 0], ['1.0.10', '1.0.9', 1], ['1.0.3-beta.1', '1.0.3', 0],
  ])('%s vs %s = %i', (a, b, want) => expect(compareVersions(a, b)).toBe(want));
  it('junk or missing never blocks (fail open)', () => {
    for (const bad of [null, undefined, '', 'latest', 5 as any]) {
      expect(parseVersion(bad)).toBeNull();
      expect(isBelowMinVersion('1.0.0', bad)).toBe(false);
      expect(isBelowMinVersion(bad, '1.0.3')).toBe(false);
    }
  });
  it('blocks only when strictly older', () => {
    expect(isBelowMinVersion('1.0.2', '1.0.3')).toBe(true);
    expect(isBelowMinVersion('1.0.3', '1.0.3')).toBe(false);
    expect(isBelowMinVersion('1.0.4', '1.0.3')).toBe(false);
  });
});

describe('X-Client-Info tag', () => {
  it('has platform and version and nothing else that could carry data', () => {
    expect(buildClientInfo('ios', '1.0.3')).toBe('rhome-app/ios/1.0.3 supabase-js');
    expect(buildClientInfo('web', null)).toBe('rhome-app/web/unknown supabase-js');
    expect(buildClientInfo('ios', '1.0.3\r\nX-Evil: 1')).not.toMatch(/[\r\n:]/);
  });
  it('lib/supabase sends it on every request', () => {
    expect(read('lib/supabase.ts')).toMatch(/global: \{ headers: \{ 'X-Client-Info': buildClientInfo\(Platform\.OS, currentAppVersion\(\)\) \} \}/);
  });
});

const rpcMock = vi.hoisted(() => ({ impl: async (_fn: string, _a: any): Promise<any> => ({ data: null, error: null }), calls: [] as any[] }));
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (fn: string, a: any) => { rpcMock.calls.push([fn, a]); return rpcMock.impl(fn, a); } } }));

describe('fetchMinAppVersion', () => {
  it('returns the server minimum', async () => {
    const { fetchMinAppVersion } = await import('../services/minAppVersionService');
    rpcMock.impl = async () => ({ data: '1.0.3', error: null });
    expect(await fetchMinAppVersion('ios')).toBe('1.0.3');
    expect(rpcMock.calls.at(-1)).toEqual(['get_min_app_version', { p_platform: 'ios' }]);
  });
  it('fails open: error, throw, empty, timeout, web', async () => {
    const { fetchMinAppVersion } = await import('../services/minAppVersionService');
    rpcMock.impl = async () => ({ data: null, error: { message: 'x' } });
    expect(await fetchMinAppVersion('ios')).toBeNull();
    rpcMock.impl = async () => { throw new Error('offline'); };
    expect(await fetchMinAppVersion('android')).toBeNull();
    rpcMock.impl = async () => ({ data: '', error: null });
    expect(await fetchMinAppVersion('ios')).toBeNull();
    rpcMock.impl = () => new Promise(() => {});
    expect(await fetchMinAppVersion('ios', 20)).toBeNull();
    const n = rpcMock.calls.length;
    expect(await fetchMinAppVersion('web')).toBeNull();
    expect(rpcMock.calls.length).toBe(n);
  });
});

describe('client version source', () => {
  it('app.json carries extra.clientVersion above the store version, store version unchanged (OTA keeps reaching old builds)', () => {
    const app = JSON.parse(read('app.json')).expo;
    expect(app.version).toBe('1.0.0');
    expect(app.runtimeVersion).toEqual({ policy: 'appVersion' });
    expect(compareVersions(app.extra.clientVersion, app.version)).toBe(1);
    expect(read('utils/appVersionRuntime.ts')).toMatch(/extra\.clientVersion \?\? /);
  });
});

describe('wiring', () => {
  it('RootNavigator shows only the update screen when required, and the hook is native-only and fail-open', () => {
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav).toMatch(/if \(updateRequired\) return <UpdateRequiredScreen \/>;\s*return <RootNavigatorInner \/>;/);
    const hook = read('hooks/useUpdateRequired.ts');
    expect(hook).toMatch(/platform !== 'ios' && platform !== 'android'\) return;/);
    expect(hook).toMatch(/AppState\.addEventListener/);
  });
  it('draft 26 is seeded empty (gate off until a row is inserted) and the RPC is anon-callable', () => {
    const sql = read('supabase/drafts/fixes/26_min_app_version.sql');
    expect(sql.replace(/--.*$/gm, '')).not.toMatch(/insert into/i);
    expect(sql).toMatch(/grant execute on function public\.get_min_app_version\(text\) to anon, authenticated/);
    expect(read('supabase/drafts/fixes/26_min_app_version.test_always_aborts.sql')).toMatch(/raise exception 'RESULT%'/);
  });
});
