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
  it('is used on the web sign-up screen', () => {
    expect(read('screens/web/WebSignUpScreen.tsx')).toContain('<ExistingAccountNotice');
  });
  it('does not put the email in the URL from a failed login', () => {
    const login = read('screens/web/WebLoginScreen.tsx');
    expect(login).not.toMatch(/WebForgotPassword' as any,\s*email/);
    expect(login).toContain('setAuthEmailPrefill(email)');
    expect(read('screens/web/WebForgotPasswordScreen.tsx')).not.toContain('route?.params?.email');
  });
  it('sets the sign-up social helper text to 14px #5F6368', () => {
    expect(read('screens/web/SocialAuthButtons.tsx')).toContain("signupSpecText: { fontSize: 14, color: '#5F6368'");
  });
});
