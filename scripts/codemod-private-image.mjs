#!/usr/bin/env node
// Photos stage 2 codemod. DRY RUN by default; pass --write to change files.
// Swaps the Image used to draw profile/avatar photos for components/PrivateImage (pass-through for everything that is not a profile-photos URL):
//   import { Image } from 'expo-image'                     -> import { PrivateImage as Image } from '<rel>/components/PrivateImage'
//   import { ..., Image, ... } from 'react-native'         -> same list without Image + import { PrivateRNImage as Image } from '<rel>/components/PrivateImage'
// Files that use static members (Image.getSize / prefetch / resolveAssetSource / queryCache) are skipped and listed: change those by hand.
// Only files that mention avatar/photo fields are touched (listing-only screens are left alone).
import fs from 'node:fs';
import path from 'node:path';

const write = process.argv.includes('--write');
const root = process.cwd();
const dirs = ['screens', 'components'];
const PHOTO = /(avatar_url|avatarUrl|\.photos\b|photos\b|profilePhoto|photoUrl|avatar)/;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  return e.isDirectory() ? walk(p) : /\.tsx$/.test(e.name) ? [p] : [];
});
const out = { changed: [], skippedStatic: [], noPhoto: 0, noImage: 0 };
for (const file of dirs.filter((d) => fs.existsSync(d)).flatMap(walk)) {
  if (file.endsWith('PrivateImage.tsx')) continue;
  let src = fs.readFileSync(file, 'utf8');
  const hasExpo = /import\s*\{[^}]*\bImage\b[^}]*\}\s*from\s*'expo-image'/.test(src);
  const rn = src.match(/import\s*\{([^}]*)\}\s*from\s*'react-native';?/);
  const hasRN = !!rn && /\bImage\b/.test(rn[1].replace(/ImageBackground|ImageStyle|ImageSourcePropType|ImageProps/g, ''));
  if (!hasExpo && !hasRN) { out.noImage++; continue; }
  if (!PHOTO.test(src)) { out.noPhoto++; continue; }
  if (/\bImage\.(getSize|getSizeWithHeaders|prefetch|resolveAssetSource|queryCache|clearMemoryCache|clearDiskCache)\b/.test(src)) { out.skippedStatic.push(file); continue; }
  const rel = path.relative(path.dirname(file), 'components/PrivateImage').replace(/\\/g, '/');
  const spec = rel.startsWith('.') ? rel : './' + rel;
  if (hasExpo) {
    src = src.replace(/import\s*\{([^}]*)\}\s*from\s*'expo-image';?/, (m, names) => {
      const rest = names.split(',').map((s) => s.trim()).filter((s) => s && s !== 'Image');
      return (rest.length ? `import { ${rest.join(', ')} } from 'expo-image';\n` : '') + `import { PrivateImage as Image } from '${spec}';`;
    });
  } else {
    src = src.replace(/import\s*\{([^}]*)\}\s*from\s*'react-native';?/, (m, names) => {
      const rest = names.split(',').map((s) => s.trim()).filter((s) => s && s !== 'Image');
      return `import { ${rest.join(', ')} } from 'react-native';\nimport { PrivateRNImage as Image } from '${spec}';`;
    });
  }
  out.changed.push(file);
  if (write) fs.writeFileSync(file, src);
}
console.log(JSON.stringify({ mode: write ? 'WRITE' : 'dry-run', changed: out.changed.length, skippedStatic: out.skippedStatic, filesWithoutPhotoFields: out.noPhoto, filesWithoutImage: out.noImage }, null, 2));
if (process.argv.includes('--list')) console.log(out.changed.join('\n'));
