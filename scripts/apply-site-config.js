#!/usr/bin/env node
/**
 * Post-export step: applies config/site.json to the built site.
 *  - allowIndexing false (default, intentional until public launch): X-Robots-Tag noindex header, robots.txt "Disallow: /", <meta name="robots" content="noindex, nofollow">, no sitemap.
 *  - allowIndexing true: header removed, robots.txt allows crawling and points at sitemap.xml, meta robots "index, follow", sitemap.xml written.
 *  - siteUrl replaces the hard-coded preview host in og:image / twitter:image.
 * Usage: node scripts/apply-site-config.js [distDir]
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dist = path.resolve(process.argv[2] || 'dist');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config', 'site.json'), 'utf8'));
const allow = cfg.allowIndexing === true;
const siteUrl = String(cfg.siteUrl || '').replace(/\/+$/, '');

// 1) _headers
const headersPath = path.join(dist, '_headers');
if (fs.existsSync(headersPath)) {
  let h = fs.readFileSync(headersPath, 'utf8');
  h = h.split('\n').filter((l) => !/^\s*X-Robots-Tag:/i.test(l)).join('\n');
  if (!allow) h = h.replace(/^\/\*\s*\n/m, (m) => m + '  X-Robots-Tag: noindex, nofollow\n');
  fs.writeFileSync(headersPath, h);
}

// 2) robots.txt + sitemap.xml
// City area guide pages come from constants/cityAreas.ts (routeBase + each area slug).
function cityAreaPaths() {
  const file = path.join(root, 'constants', 'cityAreas.ts');
  if (!fs.existsSync(file)) return [];
  const src = fs.readFileSync(file, 'utf8');
  const out = [];
  let base = null;
  for (const m of src.matchAll(/^\s*(routeBase|slug):\s*'([a-z0-9-]+)'/gm)) {
    if (m[1] === 'routeBase') { base = '/' + m[2]; out.push(base); }
    else if (base) out.push(base + '/' + m[2]);
  }
  return out;
}
const PUBLIC = ['/', '/how-it-works', '/pricing', '/about', '/download', '/faq', '/contact', '/privacy', '/terms', ...cityAreaPaths()];
fs.writeFileSync(
  path.join(dist, 'robots.txt'),
  allow ? `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n'
);
const sitemapPath = path.join(dist, 'sitemap.xml');
if (allow) {
  const urls = PUBLIC.map((p) => `  <url><loc>${siteUrl}${p === '/' ? '/' : p}</loc></url>`).join('\n');
  fs.writeFileSync(sitemapPath, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
} else if (fs.existsSync(sitemapPath)) fs.unlinkSync(sitemapPath);

// 3) index.html: robots meta + absolute image host
const htmlPath = path.join(dist, 'index.html');
if (fs.existsSync(htmlPath)) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  const robots = `<meta name="robots" content="${allow ? 'index, follow' : 'noindex, nofollow'}" />`;
  html = /<meta name="robots"[^>]*>/i.test(html) ? html.replace(/<meta name="robots"[^>]*>/i, robots) : html.replace('</head>', `  ${robots}\n</head>`);
  if (siteUrl) html = html.replace(/https:\/\/rhome-web-preview\.pages\.dev/g, siteUrl);
  fs.writeFileSync(htmlPath, html);
}
console.log(`apply-site-config: allowIndexing=${allow}, siteUrl=${siteUrl}`);
