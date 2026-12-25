/**
 * Anti-cache-poisoning guard for /_expo/static/*.
 *
 * Cloudflare Pages serves the SPA fallback (index.html, HTTP 200) for any path that
 * has no matching static file. public/_headers applies
 * "Cache-Control: public, max-age=31536000, immutable" to /_expo/static/*, so a
 * request for a bundle from an older deploy (e.g. a browser holding a stale
 * index.html) used to get index.html cached as if it were immutable JavaScript.
 *
 * This Pages Function runs for /_expo/static/* and:
 *   - passes a real static asset through unchanged, or
 *   - returns 404 text/plain with Cache-Control: no-store when the asset lookup
 *     is a 404 or the SPA HTML fallback.
 *
 * Deploy note: `wrangler pages deploy dist` reads ./functions from the working
 * directory (repo root), so deploy from the repo root. Do not copy functions/
 * into dist/.
 */

const NOT_FOUND_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function notFound(method) {
  return new Response(method === 'HEAD' ? null : 'Not Found', {
    status: 404,
    headers: NOT_FOUND_HEADERS,
  });
}

function looksLikeHtml(response) {
  const type = (response.headers.get('Content-Type') || '').toLowerCase();
  return type.includes('text/html') || type.includes('application/xhtml');
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = (request.method || 'GET').toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { ...NOT_FOUND_HEADERS, Allow: 'GET, HEAD' },
    });
  }

  let asset;
  try {
    asset = await env.ASSETS.fetch(request);
  } catch {
    return notFound(method);
  }

  if (!asset || asset.status === 404 || asset.status >= 500 || looksLikeHtml(asset)) {
    return notFound(method);
  }

  // Real asset (including 304 Not Modified and range responses): pass through.
  return asset;
}
