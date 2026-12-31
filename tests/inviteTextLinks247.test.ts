import { afterEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ platform: 'web' }));
vi.mock('react-native', () => ({ Platform: { get OS() { return env.platform; } } }));

import { INVITE_COPY, POSTAL_ADDRESS, REFERRAL_TERMS_LINE, FINISH_SIGNUP_DEFINITION } from '../constants/boostDraftStrings';
import { buildInviteUrls, canonicalInviteLink, inviteDevice, inviteEmailClipboard, inviteLayout, watchWebInviteLaunch } from '../utils/inviteShareLinks';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
  ipod: 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
};

function setNav(userAgent: string, extra: Record<string, unknown> = {}) {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 0, ...extra });
}
afterEach(() => { env.platform = 'web'; vi.unstubAllGlobals(); vi.useRealTimers(); });

const SMS = 'Join me on Rhome to find roommates in NYC: https://rhomeapp.io/invite/RHOME-TESTA7 Finish signing up and we both get a 24-hour profile boost. 18+.';

describe('invite link builders', () => {
  it.each(['ios', 'android'] as const)('native %s builds its own SMS separator', (os) => {
    env.platform = os;
    expect(inviteDevice()).toBe(os);
    const urls = buildInviteUrls('RHOME-TESTA7', inviteDevice());
    expect(urls.sms).toBe('sms:' + (os === 'ios' ? '&' : '?') + 'body=' + encodeURIComponent(SMS));
    expect(urls.sms).toContain('https%3A%2F%2Frhomeapp.io%2Finvite%2FRHOME-TESTA7');
    expect(urls.sms).toContain('18%2B.');
    expect(urls.sms).toContain('%20');
    expect(urls.sms).not.toContain('+');
    expect(decodeURIComponent(urls.sms.split('body=')[1])).toBe(SMS);
  });

  it.each([
    ['iphone', UA.iphone, 'ios', '&'],
    ['ipad', UA.ipad, 'ios', '&'],
    ['ipod', UA.ipod, 'ios', '&'],
    ['android', UA.android, 'android', '?'],
  ])('mobile web %s', (_name, ua, device, separator) => {
    setNav(ua);
    expect(inviteDevice()).toBe(device);
    expect(buildInviteUrls('RHOME-TESTA7', inviteDevice()).sms).toBe('sms:' + separator + 'body=' + encodeURIComponent(SMS));
  });

  it('detects iPad desktop mode and unknown mobile client hints', () => {
    setNav(UA.mac, { maxTouchPoints: 5 });
    expect(inviteDevice()).toBe('ios');
    setNav('Unknown', { userAgentData: { mobile: true } });
    expect(inviteDevice()).toBe('other-mobile');
    expect(buildInviteUrls('TESTA7', 'other-mobile').sms.startsWith('sms:?body=')).toBe(true);
  });

  it.each([UA.mac, UA.windows, UA.linux])('desktop web is desktop: %s', (ua) => {
    setNav(ua, { maxTouchPoints: 1 });
    expect(inviteDevice()).toBe('desktop');
  });

  it('builds the approved email with CRLF line breaks and Legal footer', () => {
    const urls = buildInviteUrls('RHOME-TESTA7', 'desktop');
    expect(urls.mail.startsWith('mailto:?subject=Join%20me%20on%20Rhome%20to%20find%20roommates%20in%20NYC&body=')).toBe(true);
    const parts = urls.mail.slice('mailto:?'.length).split('&');
    expect(parts).toHaveLength(2);
    const body = decodeURIComponent(parts[1].slice('body='.length));
    expect(body).toBe(
      "Hi,\r\n\r\nJoin me on Rhome to find roommates in NYC. Sign up with my invite link:\r\nhttps://rhomeapp.io/invite/RHOME-TESTA7\r\n\r\nWhen you finish signing up, we both get a 24-hour profile boost. If the link doesn't work, use my invite code: RHOME-TESTA7\r\n\r\nRhome is for New York City and for people 18 or older.\r\n\r\nThis is an invitation to join Rhome, sent by a friend. Always Rhome Inc., " +
      POSTAL_ADDRESS + '. To stop marketing email from Rhome, visit https://rhomeapp.io/invite-optout'
    );
    expect(body.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(parts[1]).not.toMatch(/(?<!%0D)%0A/);
    expect(inviteEmailClipboard('RHOME-TESTA7')).toBe('Subject: ' + INVITE_COPY.emailSubject + '\n\n' + INVITE_COPY.emailBody('RHOME-TESTA7'));
  });

  it('encodes reserved characters exactly once', () => {
    const code = "A&B#C+D%E?\n'";
    const urls = buildInviteUrls(code, 'android');
    expect(urls.sms.startsWith('sms:?body=')).toBe(true);
    const smsValue = urls.sms.slice('sms:?body='.length);
    expect(decodeURIComponent(smsValue)).toBe(INVITE_COPY.smsBody(code));
    expect(INVITE_COPY.smsBody(code)).toContain(canonicalInviteLink(code));
    expect(smsValue).toContain(encodeURIComponent(encodeURIComponent(code)));
    expect(smsValue).not.toMatch(/[&#?+\n]/);
    const mailBody = urls.mail.split('&body=')[1];
    expect(mailBody).not.toMatch(/[&#?+\n]/);
    expect(decodeURIComponent(mailBody)).toContain(code.replace('\n', '\r\n'));
  });

  it('uses a canonical HTTPS link and keeps SMS ASCII', () => {
    expect(canonicalInviteLink('RHOME-TESTA7')).toBe('https://rhomeapp.io/invite/RHOME-TESTA7');
    expect(canonicalInviteLink('')).toBe('');
    expect(/^[\x20-\x7e]+$/.test(INVITE_COPY.smsBody('RHOME-TESTA7'))).toBe(true);
    expect(INVITE_COPY.shareText('RHOME-TESTA7')).toBe(SMS);
  });

  it('preserves Legal strings', () => {
    expect(INVITE_COPY.terms).toBe(REFERRAL_TERMS_LINE);
    expect(REFERRAL_TERMS_LINE).toBe("Boost added when your friend finishes signing up. Boosts have no cash value and can't be transferred.");
    expect(INVITE_COPY.how[1]).toBe('2. ' + FINISH_SIGNUP_DEFINITION);
  });

  it('separates layout breakpoints from device detection', () => {
    expect(inviteLayout(320, 'web')).toMatchObject({ wide: false, narrow: true, side: 12 });
    expect(inviteLayout(390, 'web')).toMatchObject({ wide: false, narrow: false, side: 16 });
    expect(inviteLayout(768, 'web')).toMatchObject({ wide: false, maxWidth: 760 });
    expect(inviteLayout(1023, 'web').wide).toBe(false);
    expect(inviteLayout(1024, 'web')).toMatchObject({ wide: true, maxWidth: 1200, side: 40 });
    expect(inviteLayout(1440, 'ios').wide).toBe(false);
    expect(inviteLayout(1440, 'android').wide).toBe(false);
  });
});

describe('web external-app fallback heuristic', () => {
  function setup() {
    vi.useFakeTimers();
    const win = new EventTarget();
    const doc: any = new EventTarget();
    doc.visibilityState = 'visible';
    doc.hasFocus = () => true;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    return { win, doc };
  }
  it('shows mail fallback after 1500ms only if still visible and focused', () => {
    setup();
    const cb = vi.fn();
    watchWebInviteLaunch(1500, cb);
    vi.advanceTimersByTime(1499);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it.each(['blur', 'pagehide', 'hidden', 'cleanup'])('does not show fallback after %s', (event) => {
    const { win, doc } = setup();
    const cb = vi.fn();
    const cleanup = watchWebInviteLaunch(2000, cb);
    if (event === 'hidden') { doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange')); }
    else if (event === 'cleanup') cleanup();
    else win.dispatchEvent(new Event(event));
    vi.advanceTimersByTime(3000);
    expect(cb).not.toHaveBeenCalled();
  });
});
