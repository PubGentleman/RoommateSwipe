/**
 * CTO-66 / CTO-247: Invite friends with Legal's terms line. Shared by web and native.
 * User-initiated SMS and email composers, the share sheet, and copying the link/code are allowed.
 * No automatic sending and no access to contacts.
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Share, Platform, Image, Linking, Animated, AccessibilityInfo, AppState, useWindowDimensions, type ViewStyle } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useAuth } from '../../contexts/AuthContext';
import { useInviteFriendsData } from '../../hooks/useInviteFriendsData';
import { INVITE_COPY, BOOST_COPY, REFERRAL_MONTHLY_CAP } from '../../constants/boostDraftStrings';
import {
  buildInviteUrls, canonicalInviteLink, inviteDevice, inviteEmailClipboard, inviteLayout, watchWebInviteLaunch,
  type InviteDevice,
} from '../../utils/inviteShareLinks';
import { a11yState } from '../../utils/a11y';
import { BOOST_EXPLAINER_PROFILE, EXPLAINER_COLOR } from '../../constants/boostVsSuperCopy';
import { BoostTile, BODY, BODY_600, BODY_700, DISPLAY, T } from './BoostKit';
import { DISPLAY_INVITE, InviteButton, InviteIcon, SECONDARY, heading, useInviteReducedMotion, webData } from './InviteKit';
import { InviteDialog } from './InviteDialog';
import InviteQr from './InviteQr';
import { InviteMobileLink } from './InviteMobileLink';
import { ReferralCelebration } from './ReferralCelebration';
import { BOOST_ROUTES, goTo } from './boostNav';
import { InviteOverlayContext } from './inviteOverlay';

const PHOTO = require('../../assets/images/editorial/nyc-roommates-living-room.jpg');


type CopyKey = 'code' | 'link' | 'email' | 'message';
type DialogState =
  | { kind: 'mail' | 'sms' | 'share' }
  | { kind: 'copy'; key: CopyKey; text: string };

export function InviteFriendsBody() {
  const { user, isLoading } = useAuth();
  const userId = user?.id ?? null;
  // Remounting clears every code, dialog, clipboard indicator and timer on sign-out or account change.
  return <InviteFriendsContent key={userId ?? 'signed-out'} userId={userId} authLoading={!!isLoading} />;
}

function InviteFriendsContent({ userId, authLoading }: { userId: string | null; authLoading: boolean }) {
  const navigation = useNavigation<any>();
  const { overview, loading, refresh, status } = useInviteFriendsData(userId, authLoading);
  const { width, fontScale } = useWindowDimensions();
  const layout = inviteLayout(width);
  const { wide, narrow } = layout;
  const insets = useSafeAreaInsets();
  const reduced = useInviteReducedMotion();
  const [device, setDevice] = useState<InviteDevice | null>(() => Platform.OS === 'web' ? null : inviteDevice());
  const [copied, setCopied] = useState<CopyKey | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const mounted = useRef(true);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copySequence = useRef(0);
  const launchCleanup = useRef<(() => void) | null>(null);
  const lastLaunch = useRef<{ sms: number; mail: number }>({ sms: 0, mail: 0 });
  const shareLock = useRef(false);
  const textRef = useRef<any>(null);
  const mailRef = useRef<any>(null);
  const shareRef = useRef<any>(null);
  const codeCopyRef = useRef<any>(null);
  const linkCopyRef = useRef<any>(null);
  const invoker = useRef<any>(null);
  const toastAnim = useRef(new Animated.Value(1)).current;
  const setOverlay = useContext(InviteOverlayContext);

  const code = status === 'ready' && overview ? overview.code : '';
  const link = code ? (overview?.link || canonicalInviteLink(code)) : '';
  const codeRef = useRef(code);
  codeRef.current = code;
  const disabled = !code;
  const friends = overview?.friends ?? [];
  const joined = friends.filter((f) => f.status !== 'pending').length;
  const earned = friends.filter((f) => f.status === 'boost_earned').length;
  const invited = friends.length;

  useEffect(() => {
    if (Platform.OS === 'web') setDevice(inviteDevice());
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      ++copySequence.current;
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      launchCleanup.current?.();
    };
  }, []);

  // Background refreshes keep the current code. Skip the first focus; the hook already loads initially.
  const focusedOnce = useRef(false);
  useFocusEffect(useCallback(() => {
    if (focusedOnce.current) void refresh({ background: true });
    focusedOnce.current = true;
  }, [refresh]));

  useEffect(() => {
    let previous = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      if (previous !== 'active' && next === 'active' && codeRef.current && !shareLock.current) void refresh({ background: true });
      previous = next;
    });
    return () => sub.remove();
  }, [refresh]);

  const announce = useCallback((message: string) => {
    if (!mounted.current) return;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    else setAnnouncement((prev) => prev === message ? message + '\u00a0' : message);
  }, []);

  const previousStatus = useRef(status);
  useEffect(() => {
    if (previousStatus.current === 'loading' && status !== 'loading') {
      if (status === 'ready') announce(INVITE_COPY.loadedAnnouncement);
      else if (status === 'unavailable') announce(INVITE_COPY.unavailableTitle);
    }
    previousStatus.current = status;
  }, [status, announce]);

  const showToast = useCallback((message: string) => {
    if (!mounted.current) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    announce(message);
    toastAnim.stopAnimation();
    if (reduced) toastAnim.setValue(1);
    else {
      toastAnim.setValue(0);
      Animated.timing(toastAnim, { toValue: 1, duration: 150, useNativeDriver: Platform.OS !== 'web' }).start();
    }
    toastTimer.current = setTimeout(() => { if (mounted.current) setToast(null); }, 3000);
  }, [announce, reduced, toastAnim]);

  const rememberInvoker = (fallback?: any) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && !active.closest?.('[data-testid="invite-fallback-dialog"]')) {
        invoker.current = active;
        return;
      }
      if (active?.closest?.('[data-testid="invite-fallback-dialog"]') && invoker.current) return;
    }
    if (fallback) invoker.current = fallback.current ?? fallback;
  };

  const restoreFocus = (ref: React.MutableRefObject<any>) => {
    if (Platform.OS === 'web') {
      try { ref.current?.focus?.(); } catch { /* unmounted */ }
    }
  };

  const openDialog = (next: DialogState) => {
    if (mounted.current) setDialog(next);
  };

  const copy = async (key: CopyKey, explicitText?: string, overrideToast?: string) => {
    const current = codeRef.current;
    if (!current) return;
    const currentLink = overview?.link || canonicalInviteLink(current);
    const text = explicitText ?? (
      key === 'code' ? current :
      key === 'link' ? currentLink :
      key === 'email' ? inviteEmailClipboard(current) :
      INVITE_COPY.smsBody(current)
    );
    const seq = ++copySequence.current;
    if (copyTimer.current) clearTimeout(copyTimer.current);
    setCopied(null);
    let ok = false;
    try {
      ok = (await Clipboard.setStringAsync(text)) !== false;
    } catch {
      ok = false;
    }
    if (!mounted.current || seq !== copySequence.current || !codeRef.current) return;
    if (!ok) {
      openDialog({ kind: 'copy', key, text });
      return;
    }
    setCopied(key);
    copyTimer.current = setTimeout(() => { if (mounted.current) setCopied(null); }, 2000);
    const message = overrideToast ?? (
      key === 'code' ? INVITE_COPY.codeCopied :
      key === 'link' ? INVITE_COPY.linkCopied :
      key === 'email' ? INVITE_COPY.emailCopied :
      INVITE_COPY.messageCopied
    );
    setDialog(null);
    showToast(message);
  };

  const clearLaunch = () => {
    launchCleanup.current?.();
    launchCleanup.current = null;
  };

  const launch = (kind: 'sms' | 'mail') => {
    const current = codeRef.current;
    if (!current || !device) return;
    const now = Date.now();
    if (now - lastLaunch.current[kind] < 800) return;
    lastLaunch.current[kind] = now;
    rememberInvoker(kind === 'sms' ? textRef : mailRef);
    clearLaunch();
    const urls = buildInviteUrls(current, device);
    const url = kind === 'sms' ? urls.sms : urls.mail;
    const fallback = () => {
      if (mounted.current && codeRef.current === current) openDialog({ kind });
    };
    // A retry from the fallback starts a fresh launch; close the previous dialog first.
    if (dialog) setDialog(null);
    try {
      if (Platform.OS === 'web') {
        launchCleanup.current = watchWebInviteLaunch(kind === 'sms' ? 2000 : 1500, fallback);
        window.location.assign(url);
      } else {
        Promise.resolve(Linking.openURL(url)).catch(fallback);
      }
    } catch {
      clearLaunch();
      fallback();
    }
  };

  const share = () => {
    const current = codeRef.current;
    if (!current || shareLock.current) return;
    const currentLink = overview?.link || canonicalInviteLink(current);
    rememberInvoker(shareRef);
    shareLock.current = true;
    let pending: Promise<any>;
    try {
      if (Platform.OS === 'web') {
        const nav: any = typeof navigator !== 'undefined' ? navigator : null;
        const payload = { title: INVITE_COPY.emailSubject, text: INVITE_COPY.shareSheetText, url: currentLink };
        if (nav && typeof nav.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare(payload))) {
          // Must run synchronously during the click to preserve the user gesture.
          pending = Promise.resolve(nav.share(payload));
        } else {
          shareLock.current = false;
          void copy('link', undefined, INVITE_COPY.shareUnavailableCopied);
          return;
        }
      } else {
        pending = Promise.resolve(Share.share({ message: INVITE_COPY.shareText(current) }));
      }
    } catch {
      shareLock.current = false;
      openDialog({ kind: 'share' });
      return;
    }
    pending.then((result) => {
      if (result?.action === Share.dismissedAction) restoreFocus(shareRef);
    }).catch((error: any) => {
      if (error?.name === 'AbortError') {
        restoreFocus(shareRef);
        return;
      }
      invoker.current = Platform.OS === 'web' ? (shareRef.current ?? invoker.current) : shareRef.current;
      openDialog({ kind: 'share' });
    }).finally(() => {
      shareLock.current = false;
    });
  };

  const retry = () => {
    clearLaunch();
    void refresh();
  };

  const common = { reduced, narrow };
  const panel: ViewStyle = {
    backgroundColor: T.card, borderWidth: 1, borderColor: T.line, borderRadius: 16,
    padding: wide ? 24 : narrow ? 14 : 18, minWidth: 0,
  };
  const wrap: any = { flexShrink: 1, ...(Platform.OS === 'web' ? { overflowWrap: 'anywhere' } : {}) };
  const largeText = (fontScale || 1) >= 1.5;
  const desktopDevice = device === 'desktop';
  const qrStacked = width < 540 || largeText;
  const stateText = [BODY, { fontSize: 14, lineHeight: 21, color: T.ink2 }] as const;
  const cap = overview?.monthlyCap ?? REFERRAL_MONTHLY_CAP;

  const skeleton = (w: number | '100%', h = 20) => (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: w, maxWidth: '100%', height: h, borderRadius: 8, backgroundColor: T.track }} />
  );

  const backupRow = (which: 'code' | 'link') => {
    const isCode = which === 'code';
    const done = copied === which;
    return (
      <View style={{
        flexDirection: largeText ? 'column' : 'row', alignItems: largeText ? 'stretch' : 'center',
        justifyContent: 'space-between', gap: narrow ? 6 : 10, paddingVertical: 10, minHeight: 64,
        ...(isCode ? {} : { borderTopWidth: 1, borderTopColor: T.line }),
      }}>
        <View style={largeText ? { minWidth: 0 } : { minWidth: 0, flex: 1 }}>
          {disabled ? (
            status === 'loading' ? <View testID={isCode ? 'invite-code' : undefined}>{skeleton(isCode ? 100 : 130)}</View>
              : <Text testID={isCode ? 'invite-code' : undefined} style={[BODY, { fontSize: 14, lineHeight: 20, color: T.ink2 }]}>
                  {isCode ? INVITE_COPY.codeUnavailable : INVITE_COPY.linkUnavailable}
                </Text>
          ) : isCode ? (
            <Text selectable testID="invite-code" accessibilityLabel={INVITE_COPY.a11yCode(code)} aria-label={INVITE_COPY.a11yCode(code)}
              {...webData({ inviteWrap: 'true' })}
              style={[BODY_700, wrap, { fontSize: 16, lineHeight: 22, letterSpacing: 0.5, color: T.ink }]}>{code}</Text>
          ) : !wide ? (
            <InviteMobileLink link={link} label={INVITE_COPY.a11yLink + ' ' + link.replace(/^https:\/\//, '')} />
          ) : (
            <Text selectable accessibilityLabel={INVITE_COPY.a11yLink + ' ' + link.replace(/^https:\/\//, '')}
              aria-label={INVITE_COPY.a11yLink + ' ' + link.replace(/^https:\/\//, '')}
              {...webData({ inviteWrap: 'true' })}
              style={[BODY, wrap, { fontSize: 14, lineHeight: 20, color: T.ink2 }]}>{link.replace(/^https:\/\//, '')}</Text>
          )}
        </View>
        <InviteButton
          {...common}
          kind="copy"
          label={done ? INVITE_COPY.copied : isCode ? INVITE_COPY.copyCode : INVITE_COPY.copyLink}
          icon={isCode ? 'copy' : 'link'}
          copied={done}
          disabled={disabled}
          innerRef={isCode ? codeCopyRef : linkCopyRef}
          testID={isCode ? 'invite-copy-code' : 'invite-copy-link'}
          accessibilityLabel={done ? (isCode ? INVITE_COPY.a11yCopiedCode : INVITE_COPY.a11yCopiedLink) : (isCode ? INVITE_COPY.a11yCopyCode : INVITE_COPY.a11yCopyLink)}
          onPress={() => { rememberInvoker(isCode ? codeCopyRef : linkCopyRef); void copy(which); }}
        />
      </View>
    );
  };

  const bottomDistance = (insets.bottom || 12) + 70 + 12;
  const toastNode = toast ? (
    <View pointerEvents="none" style={[
      { position: Platform.OS === 'web' ? 'fixed' as any : 'absolute', zIndex: 11000 },
      wide ? { right: 40, bottom: 32, width: 400, maxWidth: '90%' as any } : { left: 16, right: 16, bottom: bottomDistance },
    ]}>
      <Animated.View testID="boost-toast" style={[
        {
          opacity: toastAnim, backgroundColor: T.ink, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16,
          flexDirection: 'row', alignItems: 'center', gap: 10,
        },
        Platform.OS === 'web'
          ? ({ boxShadow: '0 4px 16px rgba(17,17,17,.16)' } as any)
          : { shadowColor: '#111111', shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
      ]}>
        <InviteIcon name="check" size={18} color="#FFFFFF" />
        <Text style={[BODY_600, { flexShrink: 1, fontSize: 14, lineHeight: 20, color: '#FFFFFF' }]}>{toast}</Text>
      </Animated.View>
    </View>
  ) : null;

  // The overlay is rendered by the frame so it stays fixed relative to the screen.
  useEffect(() => {
    if (setOverlay) setOverlay(toast ? toastNode : null);
    // toastNode is derived only from these values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setOverlay, toast, wide, bottomDistance]);
  useEffect(() => () => setOverlay?.(null), [setOverlay]);

  return (
    <View testID="invite-friends-boost">
      <Text
        aria-live="polite"
        accessibilityLiveRegion={Platform.OS === 'ios' ? 'none' : 'polite'}
        {...(Platform.OS === 'web' ? ({ dataSet: { inviteLive: 'true' } } as any) : {})}
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
        accessibilityElementsHidden={Platform.OS === 'ios'}
      >{Platform.OS === 'ios' ? '' : announcement}</Text>

      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'flex-start' : 'stretch', gap: wide ? 24 : 12 }}>
        <View style={{ flex: wide ? 1.3 : undefined, flexGrow: wide ? 1.3 : 0, flexBasis: wide ? 0 : 'auto', minWidth: 0, gap: wide ? 16 : 12 }}>
          <View style={panel} {...a11yState({ busy: status === 'loading' })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wide ? 20 : narrow ? 8 : 12 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <BoostTile size={28} radius={8} icon={17} />
                  <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink, flexShrink: 1 }]}>{INVITE_COPY.kicker}</Text>
                </View>
                <Text {...heading(2)} {...webData({ invitePretty: 'true' })} style={[DISPLAY_INVITE, {
                  fontSize: wide ? 42 : narrow ? 28 : 32,
                  lineHeight: wide ? 46 : narrow ? 31 : 35,
                  color: T.ink, marginTop: 8,
                }]}>{INVITE_COPY.headline.replace(' +1', '\n+1')}</Text>
              </View>
              <Image
                source={PHOTO}
                aria-hidden
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                {...(Platform.OS === 'web' ? ({ alt: '' } as any) : {})}
                resizeMode="cover"
                style={{ width: wide ? 132 : narrow ? 60 : 88, height: wide ? 132 : narrow ? 78 : 100, borderRadius: 12 }}
              />
            </View>
            <Text {...webData({ invitePretty: 'true' })} style={[BODY, {
              fontSize: wide ? 16 : narrow ? 14 : 15, lineHeight: wide ? 24 : narrow ? 21 : 22,
              color: T.ink2, marginTop: 12,
            }]}>{INVITE_COPY.body}</Text>
            <Text testID="invite-boost-explainer" style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 8 }]}>{BOOST_EXPLAINER_PROFILE}</Text>

            {status === 'loading' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 }}>
                <View aria-hidden style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: T.track }} />
                <Text style={[BODY_600, { fontSize: 14, lineHeight: 20, color: T.ink2, flexShrink: 1 }]}>{INVITE_COPY.loadingLink}</Text>
              </View>
            ) : status === 'error' ? (
              <View role="alert" accessibilityRole="alert" testID="invite-load-error" style={{ marginTop: 16 }}>
                <Text style={[BODY_700, { fontSize: 16, lineHeight: 22, color: T.ink, marginBottom: 6 }]}>{INVITE_COPY.errorTitle}</Text>
                <Text style={[BODY, { fontSize: 14, lineHeight: 21, color: T.ink2, marginBottom: 12 }]}>{INVITE_COPY.errorBody}</Text>
                <InviteButton {...common} kind="primary" label={INVITE_COPY.retry} icon="refresh" onPress={retry} testID="invite-retry" />
              </View>
            ) : status === 'unavailable' ? (
              <View testID="invite-unavailable" style={{ marginTop: 16 }}>
                <Text style={[BODY_700, { fontSize: 16, lineHeight: 22, color: T.ink, marginBottom: 6 }]}>{INVITE_COPY.unavailableTitle}</Text>
                <Text style={[...stateText]}>{INVITE_COPY.unavailableBody}</Text>
              </View>
            ) : null}

            <View style={{ gap: wide ? 14 : 10, marginTop: wide ? 20 : narrow ? 14 : 16 }}>
              {device === null ? (
                <InviteButton {...common} kind="primary" label={INVITE_COPY.textFriend} icon="text" disabled onPress={() => {}} testID="invite-device-placeholder" />
              ) : !desktopDevice ? (
                <InviteButton {...common} kind="primary" label={INVITE_COPY.textFriend} icon="text" disabled={disabled}
                  onPress={() => launch('sms')} testID="invite-text-friend" hint={INVITE_COPY.a11yTextHint} innerRef={textRef} />
              ) : null}

              <InviteButton {...common} kind="primary" label={INVITE_COPY.emailFriend} icon="mail" disabled={disabled || !device}
                onPress={() => launch('mail')} testID="invite-email-friend" hint={INVITE_COPY.a11yEmailHint} innerRef={mailRef} />

              {desktopDevice ? (
                <View testID="invite-desktop-qr" style={{
                  backgroundColor: T.canvas, borderWidth: 1, borderColor: 'rgba(17,17,17,.06)', borderRadius: 16,
                  padding: 16, flexDirection: qrStacked ? 'column' : 'row',
                  alignItems: qrStacked ? 'stretch' : 'center', gap: 20,
                }}>
                  {code ? <InviteQr link={link} /> : skeleton(160, 160)}
                  <View style={qrStacked ? { minWidth: 0 } : { flex: 1, minWidth: 0 }}>
                    <Text {...heading(3)} style={[DISPLAY_INVITE, { fontSize: 21, lineHeight: 26, color: T.ink }]}>{INVITE_COPY.qrTitle}</Text>
                    <Text style={[BODY, { fontSize: 14, lineHeight: 21, color: T.ink2, marginVertical: 0, marginTop: 6, marginBottom: 12 }]}>
                      {code ? INVITE_COPY.qrBody : INVITE_COPY.qrLoading}
                    </Text>
                    <InviteButton {...common} kind="secondary" label={copied === 'link' ? INVITE_COPY.copied : INVITE_COPY.copyLink}
                      icon="link" copied={copied === 'link'} disabled={disabled}
                      accessibilityLabel={copied === 'link' ? INVITE_COPY.a11yCopiedLink : INVITE_COPY.a11yCopyLink}
                      style={{ width: 'auto' as any, alignSelf: 'flex-start', minWidth: 144 }}
                      onPress={() => { rememberInvoker(linkCopyRef); void copy('link'); }} />
                  </View>
                </View>
              ) : null}

              <InviteButton {...common} kind="secondary" label={INVITE_COPY.moreWays} icon="share" disabled={disabled}
                onPress={share} testID="invite-more-ways" hint={INVITE_COPY.a11yShareHint} innerRef={shareRef} />
            </View>
          </View>

          <View style={{ paddingHorizontal: 4, gap: 4 }}>
            <Text testID="invite-terms" {...webData({ invitePretty: 'true' })} style={[BODY, { fontSize: 14, lineHeight: 20, color: T.ink2 }]}>{INVITE_COPY.terms}</Text>
            {cap && cap > 0 ? <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.ink2 }]}>{INVITE_COPY.monthlyCap(cap)}</Text> : null}
          </View>

          <View style={[panel, {
            paddingTop: wide ? 18 : narrow ? 12 : 14,
            paddingHorizontal: wide ? 20 : narrow ? 12 : 16,
            paddingBottom: wide ? 4 : narrow ? 2 : 4,
          }]}>
            <Text {...heading(2)} style={[DISPLAY, { fontSize: 16, lineHeight: 22, fontWeight: '700', letterSpacing: 0, color: T.ink, marginBottom: 6 }]}>{INVITE_COPY.backupTitle}</Text>
            {backupRow('code')}
            {/* The desktop QR card already offers Copy link. */}
            {desktopDevice ? null : backupRow('link')}
          </View>
        </View>

        <View style={{ flex: wide ? 1 : undefined, flexGrow: wide ? 1 : 0, flexBasis: wide ? 0 : 'auto', minWidth: 0, gap: wide ? 16 : 12 }}>
          <View style={{ marginTop: wide ? 0 : 10, marginHorizontal: 2, marginBottom: -2 }}>
            <Text {...heading(2)} style={[DISPLAY, { fontSize: 21, lineHeight: 27, letterSpacing: -0.3, color: T.ink }]}>{INVITE_COPY.progressTitle}</Text>
          </View>
          <View style={panel} {...a11yState({ busy: loading && !overview })}>
            {status !== 'ready' ? (
              <Text style={[...stateText]}>{status === 'loading' ? INVITE_COPY.loadingProgress : INVITE_COPY.progressUnavailable}</Text>
            ) : (
              <>
                <View style={{ flexDirection: largeText ? 'column' : 'row', gap: 4, paddingBottom: 12 }}>
                  {[[invited, INVITE_COPY.invited], [joined, INVITE_COPY.joined], [earned, INVITE_COPY.boostEarned]].map(([n, l]) => (
                    <View key={String(l)} style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
                      <Text style={[DISPLAY, { fontSize: 24, lineHeight: 30, color: T.ink, textAlign: 'center' }]}>{n as number}</Text>
                      <Text style={[BODY, { fontSize: 14, lineHeight: 18, color: SECONDARY, marginTop: 2, textAlign: 'center' }]}>{l as string}</Text>
                    </View>
                  ))}
                </View>
                {friends.map((f, i) => {
                  const name = f.firstName || INVITE_COPY.friendFallback;
                  const pill = f.status === 'boost_earned' ? INVITE_COPY.pillBoost : f.status === 'joined' ? INVITE_COPY.joined : INVITE_COPY.invited;
                  return (
                    <View key={f.referralId} style={{
                      flexDirection: 'row', flexWrap: narrow || largeText ? 'wrap' : 'nowrap', alignItems: 'center', gap: 10,
                      paddingTop: 12, paddingBottom: i === friends.length - 1 ? 0 : 12,
                      borderTopWidth: 1, borderTopColor: T.line,
                    }}>
                      {f.avatarUrl ? (
                        <Image source={{ uri: f.avatarUrl }} style={{ width: 36, height: 36, borderRadius: 18 }} />
                      ) : (
                        <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: T.canvas, alignItems: 'center', justifyContent: 'center' }}>
                          <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink }]}>{name.charAt(0).toUpperCase()}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[BODY_600, { fontSize: 15, lineHeight: 20, color: T.ink }]}>{name}</Text>
                        <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: SECONDARY }]}>
                          {f.status === 'boost_earned' ? INVITE_COPY.friendFinished : f.status === 'joined' ? INVITE_COPY.friendJoined : INVITE_COPY.invited}
                        </Text>
                      </View>
                      <View style={{ backgroundColor: f.status === 'boost_earned' ? T.coral : T.canvas, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 9 }}>
                        <Text style={[BODY_700, { fontSize: 14, lineHeight: 18, color: T.ink }]}>{pill}</Text>
                      </View>
                    </View>
                  );
                })}
              </>
            )}
          </View>

          <View style={panel}>
            <Text {...heading(2)} style={[DISPLAY, { fontSize: 17, lineHeight: 23, fontWeight: '700', color: T.ink }]}>{INVITE_COPY.howTitle}</Text>
            <View {...(Platform.OS === 'web' ? ({ role: 'list' } as any) : {})} style={{ marginTop: 10, gap: 6 }}>
              {INVITE_COPY.how.map((h, i) => (
                <View key={h} {...(Platform.OS === 'web' ? ({ role: 'listitem' } as any) : {})} style={{ flexDirection: 'row' }}>
                  <Text style={[BODY, { width: 22, fontSize: 14, lineHeight: 21, color: T.ink2 }]}>{i + 1}.</Text>
                  <Text style={[BODY, { flex: 1, fontSize: 14, lineHeight: 21, color: T.ink2 }]}>{h.replace(/^\d+\.\s/, '')}</Text>
                </View>
              ))}
            </View>
            <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: SECONDARY, marginTop: 12 }]}>{INVITE_COPY.audience}</Text>
          </View>

          {overview?.available && overview.canEnterCodeLate ? (
            <Pressable testID="invite-late-row" accessibilityRole="button"
              accessibilityLabel={BOOST_COPY.lateRowTitle}
              onPress={() => goTo(navigation, BOOST_ROUTES.inviteCode)}
              {...webData({ inviteControl: 'secondary' })}
              style={panel}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[DISPLAY, { fontSize: 17, lineHeight: 23, fontWeight: '700', color: T.ink }]}>{BOOST_COPY.lateRowTitle}</Text>
                  <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: SECONDARY, marginTop: 2 }]}>{BOOST_COPY.lateRowSub}</Text>
                </View>
                <InviteIcon name="next" size={20} />
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>

      {dialog && code ? (
        <InviteDialog
          kind={dialog.kind}
          title={dialog.kind === 'mail' ? INVITE_COPY.mailFallbackTitle : dialog.kind === 'sms' ? INVITE_COPY.smsFallbackTitle : dialog.kind === 'share' ? INVITE_COPY.shareFailedTitle : INVITE_COPY.copyFailedTitle}
          description={dialog.kind === 'mail' ? INVITE_COPY.mailFallbackBody : dialog.kind === 'sms' ? INVITE_COPY.smsFallbackBody : dialog.kind === 'share' ? INVITE_COPY.shareFailedBody : INVITE_COPY.copyFailedBody}
          wide={wide}
          reduced={reduced}
          returnFocus={invoker.current}
          onClose={() => { clearLaunch(); setDialog(null); }}
          subject={dialog.kind === 'mail' ? INVITE_COPY.emailSubject : undefined}
          field={
            dialog.kind === 'sms' || dialog.kind === 'share' ? { value: INVITE_COPY.smsBody(code), label: INVITE_COPY.a11yMessage } :
            dialog.kind === 'copy' ? {
              value: dialog.text, manual: true,
              label: dialog.key === 'link' ? INVITE_COPY.a11yLink : dialog.key === 'code' ? INVITE_COPY.a11yCode(code) : dialog.key === 'email' ? INVITE_COPY.a11yEmail : INVITE_COPY.a11yMessage,
            } : undefined
          }
        >
          {dialog.kind === 'mail' ? (
            <>
              <InviteButton {...common} dialog kind="primary" label={INVITE_COPY.copyEmail} icon="copy" onPress={() => void copy('email')} />
              <InviteButton {...common} dialog label={INVITE_COPY.copyLink} icon="link" accessibilityLabel={INVITE_COPY.a11yCopyLink} onPress={() => void copy('link')} />
              <InviteButton {...common} dialog kind="retry" label={INVITE_COPY.retryMail} icon="mail" onPress={() => launch('mail')} />
            </>
          ) : dialog.kind === 'sms' ? (
            <>
              <InviteButton {...common} dialog kind="primary" label={INVITE_COPY.copyMessage} icon="copy" onPress={() => void copy('message')} />
              <InviteButton {...common} dialog label={INVITE_COPY.moreWays} icon="share" onPress={() => { setDialog(null); share(); }} />
            </>
          ) : dialog.kind === 'share' ? (
            <>
              <InviteButton {...common} dialog kind="primary" label={INVITE_COPY.copyMessage} icon="copy" onPress={() => void copy('message')} />
              <InviteButton {...common} dialog label={INVITE_COPY.copyLink} icon="link" accessibilityLabel={INVITE_COPY.a11yCopyLink} onPress={() => void copy('link')} />
            </>
          ) : (
            <InviteButton {...common} dialog kind="primary" label={INVITE_COPY.retryCopy} icon="copy" onPress={() => { if (dialog.kind === 'copy') void copy(dialog.key, dialog.text); }} />
          )}
        </InviteDialog>
      ) : null}

      {!setOverlay ? toastNode : null}
      <ReferralCelebration toastOnly onToast={showToast} />
    </View>
  );
}
