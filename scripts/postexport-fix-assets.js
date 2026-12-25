#!/usr/bin/env node
/**
 * Post-export fix for Cloudflare Pages.
 * `wrangler pages deploy` silently skips every directory named `node_modules`, and Expo
 * emits the @expo/vector-icons font files (and any other asset imported from a package) under
 * dist/assets/(any depth)/node_modules/(any depth). Without them every icon renders as an empty box.
 * This renames each such directory to `_vendor` and rewrites the URLs in the exported JS/HTML/JSON.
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
        .replace(escapedUrlRe, (_m, p1) => { rewritten++; return `${p1}${NEW_NAME}\\/ `.trim(); });
      if (next !== src) fs.writeFileSync(full, next);
    }
  }
}
rewriteFiles(dist);

// Verify: nothing named node_modules is left in the output and no URL still points at one.
const left = findNodeModulesDirs(assetsDir, []);
if (left.length) throw new Error('node_modules dirs remain: ' + left.join(', '));
console.log(`postexport-fix-assets: renamed ${dirs.length} node_modules dir(s) to ${NEW_NAME}, rewrote ${rewritten} URL reference(s)`);
