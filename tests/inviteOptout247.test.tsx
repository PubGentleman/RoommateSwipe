import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { supabase } from '../lib/supabase';
import { INVITE_COPY, INVITE_OPTOUT_COPY, POSTAL_ADDRESS } from '../constants/boostDraftStrings';
import { submitInviteOptout } from '../services/inviteOptoutService';
import { isInviteOptoutPath } from '../utils/inviteOptoutPath';

vi.mock('expo-splash-screen', () => ({ hideAsync: async () => {} }));

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('legal invite email and marketing opt-out', () => {
  beforeEach(() => { vi.restoreAllMocks(); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  // Enable with REQUIRE_INVITE_POSTAL_ADDRESS=1 for release checks.
  // While the flag is off, CI does not fail on the pending postal address.
  it.runIf(process.env.REQUIRE_INVITE_POSTAL_ADDRESS === '1')('release gate: postal address must be set', () => {
    expect(POSTAL_ADDRESS).toBe('101 Bedford Ave, Suite B402, Brooklyn, NY 11211');
    expect(INVITE_COPY.emailBody('TESTA7')).toContain('Always Rhome Inc., 101 Bedford Ave, Suite B402, Brooklyn, NY 11211.');
    expect(INVITE_COPY.emailBody('TESTA7')).not.toContain('Always Rhome Inc., Always Rhome Inc.');
    expect(POSTAL_ADDRESS).not.toContain('ADDRESS_PENDING');
    expect(INVITE_COPY.emailBody('TESTA7')).not.toContain('ADDRESS_PENDING');
  });

  it('uses the final Legal footer exactly once', () => {
    const footer = 'This is an invitation to join Rhome, sent by a friend. Always Rhome Inc., ' + POSTAL_ADDRESS +
      '. To stop marketing email from Rhome, visit https://rhomeapp.io/invite-optout';
    expect(INVITE_COPY.emailFooter()).toBe(footer);
    const body = INVITE_COPY.emailBody('TESTA7');
    expect(body.endsWith('\n\n' + footer)).toBe(true);
    expect(body.split(footer)).toHaveLength(2);
  });

  it('sends only an explicitly submitted normalized opt-out address through the RPC', async () => {
    const rpc = (vi.spyOn(supabase, 'rpc') as any).mockResolvedValue({ data: { ok: true, status: 'received' }, error: null });
    expect(await submitInviteOptout('  Person+Tag@Example.COM ')).toBe('received');
    expect(rpc).toHaveBeenCalledWith('invite_optout', { email: 'person+tag@example.com' });
    rpc.mockClear();
    expect(await submitInviteOptout('')).toBe('invalid_email');
    expect(await submitInviteOptout('bad@example')).toBe('invalid_email');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('returns errors for server failures and timeouts', async () => {
    vi.useFakeTimers();
    const rpc = vi.spyOn(supabase, 'rpc') as any;
    rpc.mockResolvedValueOnce({ data: { ok: false, status: 'rate_limited' }, error: null });
    expect(await submitInviteOptout('a@example.com')).toBe('rate_limited');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    expect(await submitInviteOptout('a@example.com')).toBe('error');
    rpc.mockReturnValueOnce(new Promise(() => {}) as any);
    const pending = submitInviteOptout('a@example.com');
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pending).toBe('error');
  });

  it('renders the public page with final copy without making a request', async () => {
    const rpc = vi.spyOn(supabase, 'rpc') as any;
    const Page = (await import('../screens/web/WebInviteOptoutScreen.web')).default;
    const html = renderToStaticMarkup(React.createElement(Page))
      .replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
    expect(html).toContain(INVITE_OPTOUT_COPY.heading);
    expect(html).toContain(INVITE_OPTOUT_COPY.body);
    expect(html).toContain('>Opt out</button>');
    expect(html).not.toContain('Other Rhome emails will not change.');
    expect(rpc).not.toHaveBeenCalled();
    expect(isInviteOptoutPath('/invite-optout')).toBe(true);
    expect(isInviteOptoutPath('/invite-optout/')).toBe(true);
    expect(isInviteOptoutPath('/invite/RHOME-TESTA7')).toBe(false);
  });

  it('leaves the recipient empty and lets the user send from their own app', () => {
    const body = read('components/boost/InviteFriendsBody.tsx');
    const links = read('utils/inviteShareLinks.ts');
    expect(links).toContain("'mailto:?subject='");
    expect(body).not.toMatch(/expo-contacts|supabase\.|sendEmail|fetch\(/);
    expect(links).not.toMatch(/expo-contacts|supabase\.|sendEmail|fetch\(/);
  });
});
