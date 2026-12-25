import { describe, it, expect } from 'vitest';
import { onRequest } from '../functions/_expo/static/[[path]].js';

const BUNDLE = '/_expo/static/js/web/index-d0c9e797868a926fe3690b41a5d79c6a.js';

function assetsEnv(handler: (req: Request) => Response | Promise<Response>) {
  const calls: string[] = [];
  return {
    calls,
    env: {
      ASSETS: {
        fetch: async (req: Request) => {
          calls.push(new URL(req.url).pathname);
          return handler(req);
        },
      },
    },
  };
}

describe('Pages Function: /_expo/static/* anti-cache-poisoning guard', () => {
  it('passes a real JS asset through unchanged', async () => {
    const body = 'console.log("bundle");';
    const { env, calls } = assetsEnv(
      () =>
        new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'application/javascript',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        }),
    );
    const res = await onRequest({ request: new Request('https://rhomeapp.io' + BUNDLE), env });
    expect(calls).toEqual([BUNDLE]);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/javascript');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(await res.text()).toBe(body);
  });

  it('returns 404 text/plain no-store when a missing asset gets the SPA HTML fallback', async () => {
    const { env } = assetsEnv(
      () =>
        new Response('<!DOCTYPE html><html><body>app</body></html>', {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        }),
    );
    const res = await onRequest({
      request: new Request('https://rhomeapp.io/_expo/static/js/web/does-not-exist.js'),
      env,
    });
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toMatch(/^text\/plain/);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('Not Found');
  });

  it('returns 404 no-store when the asset lookup itself is a 404', async () => {
    const { env } = assetsEnv(() => new Response('missing', { status: 404 }));
    const res = await onRequest({
      request: new Request('https://rhomeapp.io/_expo/static/css/old.css'),
      env,
    });
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 404 no-store with an empty body for HEAD on a missing asset', async () => {
    const { env } = assetsEnv(
      () => new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const res = await onRequest({
      request: new Request('https://rhomeapp.io/_expo/static/js/web/old.js', { method: 'HEAD' }),
      env,
    });
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('');
  });

  it('passes through a 304 revalidation of a real asset', async () => {
    const { env } = assetsEnv(() => new Response(null, { status: 304 }));
    const res = await onRequest({ request: new Request('https://rhomeapp.io' + BUNDLE), env });
    expect(res.status).toBe(304);
  });
});
