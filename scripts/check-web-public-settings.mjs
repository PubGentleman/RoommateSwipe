#!/usr/bin/env node
// Fails (exit 1) when any required public setting is missing from the web build environment or bundle.
// Usage: node scripts/check-web-public-settings.mjs <dist-dir> [required-list]
// Prints setting NAMES and pass/fail only. Never prints a value.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = process.argv[2] || 'dist';
const listFile = process.argv[3] || path.join(here, 'required-web-public-settings.txt');

function readList(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .filter(Boolean)
    .map((l) => {
      const [name, kind = 'value'] = l.split(/\s+/);
      if (!/^EXPO_PUBLIC_[A-Z0-9_]+$/.test(name) || !['value', 'flag'].includes(kind)) {
        throw new Error('Bad line in required settings list: ' + name);
      }
      return { name, kind };
    });
}

function bundleFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|mjs|html)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

const required = readList(listFile);
const problems = [];
const env = process.env;

if (!fs.existsSync(distDir)) problems.push('build output directory ' + distDir + ' does not exist');
const files = fs.existsSync(distDir) ? bundleFiles(distDir) : [];
if (fs.existsSync(distDir) && files.length === 0) problems.push('no .js or .html files found in ' + distDir);
const contents = files.map((f) => fs.readFileSync(f, 'utf8'));

for (const { name, kind } of required) {
  const v = typeof env[name] === 'string' ? env[name].trim() : '';
  if (!v) {
    problems.push(name + ' is missing from the build environment');
    continue;
  }
  if (kind === 'flag') {
    if (v !== 'true' && v !== 'false') problems.push(name + ' must be exactly true or false');
    console.log('  ok   ' + name + ' (flag, build environment)');
    continue;
  }
  const found = contents.some((c) => c.includes(v));
  if (!found) problems.push(name + ' is set but its value is missing from the bundle in ' + distDir);
  else console.log('  ok   ' + name + ' (present in bundle)');
}

if (problems.length) {
  console.error('ERROR: required public settings check failed:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('check-web-public-settings: all ' + required.length + ' required public settings present');
