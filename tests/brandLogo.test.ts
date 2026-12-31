import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');
const png = (p: string) => {
  const b = fs.readFileSync(path.join(root, p));
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe('web brand assets', () => {
  it('ships the favicon set and og image at the right sizes', () => {
    expect(png('public/favicon-32.png')).toEqual({ w: 32, h: 32 });
    expect(png('public/favicon-192.png')).toEqual({ w: 192, h: 192 });
    expect(png('public/apple-touch-icon.png')).toEqual({ w: 180, h: 180 });
    expect(png('public/og-image.png')).toEqual({ w: 1200, h: 630 });
    expect(fs.statSync(path.join(root, 'public/favicon.ico')).size).toBeGreaterThan(100);
  });
  it('ships both transparent logo variants', () => {
    for (const v of ['onlight', 'ondark']) {
      const a = png(`assets/web/rhome-logo-${v}.png`);
      expect(a.w).toBe(960);
      expect(a.w / a.h).toBeGreaterThan(2.5);
      png(`public/rhome-logo-${v}.png`);
    }
  });
  it('the Expo HTML template links icons and og:image', () => {
    const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
    for (const s of ['/favicon.ico', '/favicon-32.png', '/favicon-192.png', '/apple-touch-icon.png', 'og:image']) {
      expect(html).toContain(s);
    }
  });
  it('web headers use the logo image, not a text wordmark', () => {
    for (const f of ['components/WebNavBar.tsx', 'components/WebSidebar.tsx', 'screens/web/host/_shell.tsx', 'screens/web/WebLoginScreen.tsx', 'screens/WebLandingScreen.tsx']) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      expect(src.includes('WebBrandLogo') || src.includes('D3AuthShell')).toBe(true);
      expect(src).not.toMatch(/>Rhome<Text/);
    }
  });
});
