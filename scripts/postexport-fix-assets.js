#!/usr/bin/env node
/**
 * Post-export fix for Cloudflare Pages.
 * wrangler pages deploy silently skips every directory named node_modules, and Expo
 * emits the @expo/vector-icons font files (and any other asset imported from a package) under
 * dist/assets/(any depth)/node_modules/(any depth). Without them every icon renders as an empty box.
 * This renames each such directory to _vendor, rewrites the URLs in the exported JS/HTML/JSON,
 * and verifies every referenced font asset (.ttf/.woff2/.otf) actually exists on disk inside dist/.
 * Usage: node scripts/postexport-fix-assets.js [distDir]
 */
const fs = require('fs');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const assetsDir = path.join(dist, 'assets');
const NEW_NAME = '_vendor';

function findNodeModulesDirs(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name === 'node_modules') out.push(full);
    else findNodeModulesDirs(full, out);
  }
  return out;
}

const dirs = findNodeModulesDirs(assetsDir, []);
for (const d of dirs) {
  const target = path.join(path.dirname(d), NEW_NAME);
  if (fs.existsSync(target)) throw new Error(`${target} already exists`);
  fs.renameSync(d, target);
}

// Rewrite references: only inside /assets/... URL paths, never generic code strings.
const urlRe = /(\/assets\/(?:[A-Za-z0-9_.@~-]+\/)*?)node_modules\//g;
const escapedUrlRe = /(\\\/assets\\\/(?:[A-Za-z0-9_.@~-]+\\\/)*?)node_modules\\\//g;
let rewritten = 0;
function rewriteFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) rewriteFiles(full);
    else if (/\.(js|html|json|css|map)$/.test(entry.name)) {
      const src = fs.readFileSync(full, 'utf8');
      const next = src
        .replace(urlRe, (_m, p1) => { rewritten++; return `${p1}${NEW_NAME}/`; })
        .replace(escapedUrlRe, (_m, p1) => { rewritten++; return `${p1}${NEW_NAME}\\\/`; });
      if (next !== src) fs.writeFileSync(full, next);
    }
  }
}
rewriteFiles(dist);

// Verify: nothing named node_modules is left in the output.
const left = findNodeModulesDirs(assetsDir, []);
if (left.length) throw new Error('node_modules dirs remain: ' + left.join(', '));

// Verify: every .ttf / .woff2 / .otf font URL referenced in exported web JS bundles exists on disk
// and does not point at node_modules or a symlinked sibling worktree directory (e.g. /assets/_rhome-...).
const jsDir = path.join(dist, '_expo', 'static', 'js', 'web');
const fontUrlRe = /\/assets\/[A-Za-z0-9_.@~/-]+\.(?:ttf|woff2|otf)(?:\?[^"'\s)]*)?/gi;
const fontRefs = new Set();
if (fs.existsSync(jsDir)) {
  for (const entry of fs.readdirSync(jsDir)) {
    if (!entry.endsWith('.js')) continue;
    const bundle = fs.readFileSync(path.join(jsDir, entry), 'utf8').replace(/\\\//g, '/');
    let m;
    while ((m = fontUrlRe.exec(bundle)) !== null) {
      fontRefs.add(m[0].split('?')[0]);
    }
  }
}

const badUrls = [];
const missingFonts = [];
for (const ref of fontRefs) {
  if (/\/node_modules\//.test(ref) || /^\/assets\/_rhome-/.test(ref)) {
    badUrls.push(ref);
    continue;
  }
  const diskPath = path.join(dist, ref.replace(/^\//, ''));
  if (!fs.existsSync(diskPath)) {
    missingFonts.push(ref);
  }
}
if (badUrls.length) {
  throw new Error('Disallowed font asset URL(s) in bundle: ' + badUrls.join(', '));
}
if (missingFonts.length) {
  throw new Error('Referenced font asset(s) missing from dist/: ' + missingFonts.join(', '));
}

console.log(`postexport-fix-assets: renamed ${dirs.length} node_modules dir(s) to ${NEW_NAME}, rewrote ${rewritten} URL reference(s), verified ${fontRefs.size} font asset(s) on disk`);
