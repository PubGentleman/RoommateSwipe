import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');

/** Follow Batch 8 route wrappers to the shared implementation they actually render. */
export function batch8Target(p: string): string {
  const seen = new Set<string>();
  let cur = p;
  while (!seen.has(cur)) {
    seen.add(cur);
    const abs = path.join(ROOT, cur);
    if (!fs.existsSync(abs)) break;
    const s = fs.readFileSync(abs, 'utf8');
    let target: string | undefined;
    if (s.length < 1000) {
      for (const m of s.matchAll(/import\s+(\w+)\s+from\s+['"]([^'"]+)['"]/g)) {
        const [, name, spec] = m;
        const rendersDefault = new RegExp('export\\s+default\\s+' + name + '\\b').test(s);
        const rendersJsx = new RegExp('<' + name + '\\b').test(s);
        if ((rendersDefault || rendersJsx) && /(B8Screen|PrivacyBlockingScreen|batch8\/ManageSubscriptionPanel)$/.test(spec)) {
          target = path.relative(ROOT, path.resolve(path.dirname(abs), spec)) + '.tsx';
          break;
        }
      }
    }
    if (!target && (cur === 'screens/web/WebHostPricingScreen.tsx' || cur === 'screens/host/HostPricingScreen.tsx') &&
        s.includes('legacyManagement?: boolean') && s.includes('<ManageSubscriptionPanel />')) {
      target = 'components/batch8/ManageSubscriptionPanel.tsx';
    }
    if (!target || !fs.existsSync(path.join(ROOT, target))) break;
    cur = target;
  }
  return cur;
}

export function readBatch8(p: string): string {
  const target = batch8Target(p);
  let s = fs.readFileSync(path.join(ROOT, target), 'utf8');
  // Merged pricing routes show Batch 3 pricing normally and Batch 8 management on request.
  if ((p === 'screens/web/WebHostPricingScreen.tsx' || p === 'screens/host/HostPricingScreen.tsx') &&
      s.includes('legacyManagement?: boolean') && s.includes('<ManageSubscriptionPanel />')) {
    s += '\n' + fs.readFileSync(path.join(ROOT, 'components/batch8/ManageSubscriptionPanel.tsx'), 'utf8');
  }
  if (s.includes("import BillingPortalB8 from '../../components/batch8/BillingPortalB8'") && /<BillingPortalB8\b/.test(s)) {
    s += '\n' + fs.readFileSync(path.join(ROOT, 'components/batch8/BillingPortalB8.tsx'), 'utf8');
  }
  return s;
}
