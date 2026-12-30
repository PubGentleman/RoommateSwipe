import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// Runs the live-test script only against fake browser and network objects. No network access.
const source = fs.readFileSync(path.resolve(__dirname, '../scripts/live-google-nonce-test.mjs'), 'utf8');

async function simulate(opts: { args?: string[]; env?: Record<string, string>; accepted?: string[]; failCall?: number } = {}) {
  const launches: any[] = [];
  const logouts: string[] = [];
  const logs: string[] = [];
  let handler: any = null;
  let exit: number | null = null;
  let calls = 0;
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const email = 'test@example.invalid';
  const idToken = b({ alg: 'RS256' }) + '.' + b({ email, nonce: 'hashed' }) + '.sig';

  const chromium = {
    launch: async (options: any) => {
      launches.push(options);
      return {
        newContext: async () => ({
          newPage: () => ({
            goto: async () => handler(
              { abort: async () => {} },
              { postData: () => JSON.stringify({ provider: 'google', id_token: idToken, nonce: 'raw' }) },
            ),
          }),
          route: async (_re: unknown, fn: any) => { handler = fn; },
        }),
        close: async () => {},
      };
    },
  };
  const fetch = async (url: string, init: any) => {
    if (url.includes('/logout?scope=local')) {
      logouts.push(init.headers.authorization);
      return { ok: true, status: 204 };
    }
    calls += 1;
    if (opts.failCall === calls) throw new Error('network');
    const body = JSON.parse(init.body);
    const kind = body.nonce === 'raw' ? 'control' : body.nonce === undefined ? 'missing' : 'wrong';
    const ok = kind === 'control' || (opts.accepted || []).includes(kind);
    return {
      status: ok ? 200 : 400,
      json: async () => ok ? { access_token: 'session-' + kind } : { msg: 'invalid nonce' },
    };
  };
  const code = source.slice(source.indexOf('\n') + 1).replace("import { chromium } from 'playwright';", 'const { chromium } = playwright;');
  try {
    await vm.runInNewContext('(async () => {\n' + code + '\n})()', {
      playwright: { chromium }, fetch, Buffer,
      console: { log: (...a: any[]) => logs.push(a.join(' ')), error: (...a: any[]) => logs.push(a.join(' ')) },
      setTimeout,
      process: {
        argv: ['node', 'script', ...(opts.args || [])],
        env: { TEST_ACCOUNT_EMAIL: email, EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'test-anon', ...(opts.env || {}) },
        exit: (n: number) => { exit = n; throw new Error('exit'); },
      },
    });
  } catch (e: any) {
    if (e.message !== 'exit') throw e;
  }
  return { launches, logouts, logs, exit };
}

describe('live Google nonce test script (fully mocked)', () => {
  it('uses Playwright Chromium by default and installed Chrome on request', async () => {
    expect((await simulate()).launches).toEqual([{ headless: false }]);
    expect((await simulate({ args: ['--chrome'] })).launches).toEqual([{ channel: 'chrome', headless: false }]);
    expect((await simulate({ env: { GOOGLE_TEST_BROWSER: 'chrome' } })).launches).toEqual([{ channel: 'chrome', headless: false }]);
    const bad = await simulate({ args: ['--unknown'] });
    expect(bad.exit).toBe(2);
    expect(bad.launches).toEqual([]);
  });

  it('signs out every returned session, including wrong-nonce and missing-nonce calls', async () => {
    const normal = await simulate();
    expect(normal.logouts).toEqual(['Bearer session-control']);
    expect(normal.exit).toBe(0);

    const accepted = await simulate({ accepted: ['wrong', 'missing'] });
    expect(accepted.logouts.sort()).toEqual(['Bearer session-control', 'Bearer session-missing', 'Bearer session-wrong']);
    expect(accepted.exit).toBe(1);
    expect(accepted.logs.join('\n')).not.toContain('session-wrong');
  });

  it('still signs out earlier sessions if a later request fails', async () => {
    const r = await simulate({ accepted: ['wrong'], failCall: 2 });
    expect(r.logouts).toEqual(['Bearer session-wrong']);
    expect(r.exit).toBe(1);
  });
});
