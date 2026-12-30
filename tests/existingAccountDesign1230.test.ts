import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('Designer spec: existing-account box (Dec 30 2026)', () => {
  const notice = read('components/auth/ExistingAccountNotice.tsx');
  it('uses the spec box colours, radius, padding and spacing', () => {
    for (const s of ["backgroundColor: '#FFF1EF'", "borderColor: 'rgba(198,47,40,0.30)'", 'borderRadius: 12', 'paddingTop: 12', 'paddingHorizontal: 16', 'paddingBottom: 4', 'marginTop: 24', 'marginBottom: 16']) {
      expect(notice).toContain(s);
    }
  });
  it('styles the message and links as specified', () => {
    expect(notice).toContain("fontWeight: '500'");
    expect(notice).toContain('lineHeight: 20');
    expect(notice).toContain("color: '#C62F28'");
    expect(notice).toContain("fontWeight: '600'");
    expect(notice).toContain('minHeight: 44');
    expect(notice).toContain('minWidth: 44');
    expect(notice).toContain('columnGap: 16');
    expect(notice).toContain('accessibilityRole="alert"');
  });
  it('is used on the native sign-up flow', () => {
    expect(read('screens/auth/SignUpFlow.tsx')).toContain('<ExistingAccountNotice');
  });
});
