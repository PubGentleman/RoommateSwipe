import { Platform } from 'react-native';
import { INVITE_COPY, INVITE_EMAIL_SUBJECT_PREFIX } from '../constants/boostDraftStrings';

export type InviteDevice = 'ios' | 'android' | 'other-mobile' | 'desktop';

export function inviteDevice(): InviteDevice {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if ((navigator as any).userAgentData?.mobile === true) return 'other-mobile';
  return 'desktop';
}

export function canonicalInviteLink(code: string): string {
  return code ? 'https://rhomeapp.io/invite/' + encodeURIComponent(code) : '';
}

export function buildInviteUrls(code: string, device: InviteDevice) {
  const separator = device === 'ios' ? '&' : '?';
  const emailBody = INVITE_COPY.emailBody(code).replace(/\r?\n/g, '\r\n');
  return {
    sms: 'sms:' + separator + 'body=' + encodeURIComponent(INVITE_COPY.smsBody(code)),
    mail: 'mailto:?subject=' + encodeURIComponent(INVITE_COPY.emailSubject)
        + '&body=' + encodeURIComponent(emailBody),
  };
}

export function inviteEmailClipboard(code: string): string {
  return INVITE_EMAIL_SUBJECT_PREFIX + INVITE_COPY.emailSubject + '\n\n' + INVITE_COPY.emailBody(code);
}

export type InviteLayout = { wide: boolean; narrow: boolean; side: number; maxWidth: number | undefined };

export function inviteLayout(width: number, platform: string = Platform.OS): InviteLayout {
  const wide = platform === 'web' && width >= 1024;
  const narrow = width < 360;
  return {
    wide,
    narrow,
    side: wide ? 40 : narrow ? 12 : 16,
    maxWidth: wide ? 1200 : platform === 'web' && width >= 768 ? 760 : undefined,
  };
}

/** Register before launching. Losing visibility or focus is only a hint that another app opened. */
export function watchWebInviteLaunch(delay: number, onFallback: () => void): () => void {
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    if (!active) return;
    active = false;
    if (timer) clearTimeout(timer);
    window.removeEventListener('blur', cleanup);
    window.removeEventListener('pagehide', cleanup);
    document.removeEventListener('visibilitychange', visibility);
  };
  const visibility = () => {
    if (document.visibilityState === 'hidden') cleanup();
  };
  window.addEventListener('blur', cleanup);
  window.addEventListener('pagehide', cleanup);
  document.addEventListener('visibilitychange', visibility);
  timer = setTimeout(() => {
    if (!active) return;
    const focused = document.visibilityState === 'visible' && document.hasFocus();
    cleanup();
    if (focused) onFallback();
  }, delay);
  return cleanup;
}
