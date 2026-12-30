import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { onRequest as privacy } from '../functions/privacy.js';
import { onRequest as terms } from '../functions/terms.js';

const app = '<!DOCTYPE html><html><head><meta name="robots" content="noindex, nofollow"></head><body>current app</body></html>';

describe('current policy pages', () => {
  it.each([
    ['/privacy', privacy],
    ['/terms', terms],
  ] as const)('%s serves the current app shell and requires revalidation', async (path, handler) => {
    const calls: string[] = [];
    const env = {
      ASSETS: {
        fetch: async (req: Request) => {
          calls.push(new URL(req.url).pathname);
          return new Response(app, {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'public, s-maxage=604800',
              Age: '16000',
            },
          });
        },
      },
    };
    const res = await handler({ request: new Request('https://rhomeapp.io' + path), env });
    expect(calls).toEqual(['/']);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(app);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(res.headers.get('Age')).toBeNull();
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');

    const head = await handler({ request: new Request('https://rhomeapp.io' + path, { method: 'HEAD' }), env });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });

  it('routes only policy pages and the existing asset guard through Functions', () => {
    const routes = JSON.parse(readFileSync(resolve(__dirname, '../public/_routes.json'), 'utf8'));
    // The website Google Sign-In callback on rhomeapp.io is also a Pages Function route.
    expect(routes.include).toEqual(['/_expo/static/*', '/privacy', '/privacy/', '/terms', '/terms/', '/auth/google/callback']);
  });

  it('keeps long caching for hashed assets and revalidates policy HTML', () => {
    const headers = readFileSync(resolve(__dirname, '../public/_headers'), 'utf8');
    for (const path of ['/_expo/static/*', '/assets/*']) {
      expect(headers).toContain(path + '\n' + '  Cache-Control: public, max-age=31536000, immutable');
    }
    for (const path of ['/', '/privacy', '/terms', '/*.html']) {
      expect(headers).toContain(path + '\n' + '  Cache-Control: public, max-age=0, must-revalidate');
    }
    expect(headers).not.toContain('s-maxage');
  });

  it('does not cache a failure to load the app shell', async () => {
    const res = await privacy({
      request: new Request('https://rhomeapp.io/privacy'),
      env: { ASSETS: { fetch: async () => new Response('missing', { status: 404 }) } },
    });
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});
