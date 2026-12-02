import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('fix 04: billing portal', () => {
  const fn = read('supabase/functions/create-billing-portal-session/index.ts');
  const code = fn.replace(/^\s*\/\/.*$/gm, '');
  it('uses subscriptions.stripe_customer_id (service role), not the non-existent profiles column', () => {
    expect(code).not.toContain("from('profiles')");
    expect(code).not.toContain('profiles.stripe_customer_id');
    expect(code).toContain("from('subscriptions')");
    expect(code).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(code).toContain(".eq('user_id', user.id)");
  });
  it('finds a customer by our own metadata, never by e-mail alone', () => {
    expect(code).toContain("metadata['supabase_user_id']");
    expect(code).not.toContain('customers.list({ email');
  });
  it('allows the Cloudflare Pages web app as a return URL', () => {
    expect(code).toContain('rhome-web-preview.pages.dev');
    expect(code).toContain("u.protocol === 'https:'");
  });
  it('the draft copy equals the repo copy; the client wrapper reads the function error message', () => {
    expect(read('supabase/drafts/fixes/functions/create-billing-portal-session/index.ts')).toBe(fn);
    const svc = read('services/billingPortalService.ts');
    expect(svc).toContain("invoke('create-billing-portal-session'");
    expect(svc).toContain('context?.json');
  });
});
