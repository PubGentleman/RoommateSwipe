/**
 * Mobile-web helpers for the glass tab bar (Designer spec, FINAL labeled section, Dec 30 2026).
 * - useGlassBarDark: dark glass follows the phone's dark mode (or the saved Light/Dark choice), live.
 * - useGlassKeyboardOpen: hide the bar while the on-screen keyboard is open.
 * - useGlassContentClearance: content scrolls behind the bar; scrollers get bottom padding so the last item
 *   can be scrolled fully clear of it, without padding twice.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useThemeContext } from '../../contexts/ThemeContext';
import { resolveTheme } from '../../contexts/themePreference';
import { GLASS_LABELED, glassBottomDistance } from './glassTabBarLayout';

const isWeb = Platform.OS === 'web';

export function useGlassBarDark(): boolean {
  const { themePreference, systemColorScheme } = useThemeContext();
  if (!isWeb) return false;
  return resolveTheme(themePreference, systemColorScheme) === 'dark';
}

/** Safe-area bottom inset in CSS px (env(safe-area-inset-bottom)). */
export function readSafeAreaBottom(): number {
  if (!isWeb || typeof document === 'undefined' || !document.body) return 0;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom, 0px);visibility:hidden;pointer-events:none;';
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return Math.round(h);
}

export function useGlassKeyboardOpen(enabled: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled || !isWeb || typeof window === 'undefined' || !window.visualViewport) {
      setOpen(false);
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      setOpen(typing && vv.scale <= 1.01 && covered > 80);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, [enabled]);
  return open;
}

const OBSERVE_OPTIONS: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['style', 'class'],
};

const PAD_ATTR = 'data-rhome-glass-pad';
const TOAST_STYLE_ID = 'rhome-glass-toast-css';

type Saved = { value: string; priority: string };

/**
 * While the mobile-web glass bar is visible:
 * - every vertical scroller that reaches the bottom of the screen gets bottom padding of at least
 *   (bar height + bottom distance + 16) inside its content, so the last item scrolls clear of the capsule;
 * - toasts sit 12px above the capsule.
 */
export function useGlassContentClearance(active: boolean): void {
  const saved = useRef(new Map<HTMLElement, Saved>());
  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    const store = saved.current;
    const restoreAll = () => {
      store.forEach((prev, el) => {
        if (prev.value) el.style.setProperty('padding-bottom', prev.value, prev.priority);
        else el.style.removeProperty('padding-bottom');
        el.removeAttribute(PAD_ATTR);
      });
      store.clear();
      document.getElementById(TOAST_STYLE_ID)?.remove();
      document.documentElement.style.removeProperty('--rhome-glass-toast-bottom');
    };
    if (!active) {
      restoreAll();
      return;
    }
    let raf = 0;
    // Safe-area inset, measured once when the bar appears and again on resize/rotation, then reused.
    // Measuring adds and removes a probe element, so doing it on every pass made the body watcher
    // below see a change and schedule another pass every frame, forever.
    let safe = readSafeAreaBottom();
    const apply = () => {
      raf = 0;
      const clearance = GLASS_LABELED.height + glassBottomDistance(safe) + GLASS_LABELED.contentGap;
      const toastBottom = GLASS_LABELED.height + glassBottomDistance(safe) + 12;
      document.documentElement.style.setProperty('--rhome-glass-toast-bottom', toastBottom + 'px');
      if (!document.getElementById(TOAST_STYLE_ID)) {
        const st = document.createElement('style');
        st.id = TOAST_STYLE_ID;
        st.textContent = '@media (max-width: 767px){[data-testid="toast-host"]{bottom:var(--rhome-glass-toast-bottom, 94px) !important;z-index:400 !important;}}';
        document.head.appendChild(st);
      }
      const vh = window.innerHeight;
      const all = document.body.querySelectorAll<HTMLElement>('div');
      const seen = new Set<HTMLElement>();
      all.forEach((el) => {
        const cs = getComputedStyle(el);
        const oy = cs.overflowY;
        if (oy !== 'auto' && oy !== 'scroll') return;
        const r = el.getBoundingClientRect();
        if (r.height < 120 || r.bottom < vh - 2 || r.width < 200) return;
        // Skip horizontal carousels.
        if (el.scrollWidth > el.clientWidth + 2 && el.scrollHeight <= el.clientHeight + 2 && oy !== 'scroll') return;
        const content = el.firstElementChild as HTMLElement | null;
        if (!content) return;
        seen.add(content);
        if (!store.has(content)) {
          store.set(content, { value: content.style.getPropertyValue('padding-bottom'), priority: content.style.getPropertyPriority('padding-bottom') });
        }
        const prev = store.get(content)!;
        // Measure the element's own padding without our override.
        const current = parseFloat(getComputedStyle(content).paddingBottom) || 0;
        const applied = content.hasAttribute(PAD_ATTR) ? parseFloat(content.getAttribute(PAD_ATTR) || '0') || 0 : null;
        const own = applied != null && Math.abs(current - applied) < 0.5 ? parseFloat(prev.value) || 0 : current;
        if (own >= clearance) {
          if (applied != null) {
            if (prev.value) content.style.setProperty('padding-bottom', prev.value, prev.priority);
            else content.style.removeProperty('padding-bottom');
            content.removeAttribute(PAD_ATTR);
          }
          return;
        }
        if (applied !== clearance) {
          content.style.setProperty('padding-bottom', clearance + 'px', 'important');
          content.setAttribute(PAD_ATTR, String(clearance));
        }
      });
      // Restore scrollers that no longer reach the bottom (e.g. after navigation).
      store.forEach((prev, el) => {
        if (seen.has(el) || !el.isConnected) {
          if (!el.isConnected) store.delete(el);
          return;
        }
        if (el.hasAttribute(PAD_ATTR)) {
          if (prev.value) el.style.setProperty('padding-bottom', prev.value, prev.priority);
          else el.style.removeProperty('padding-bottom');
          el.removeAttribute(PAD_ATTR);
        }
        store.delete(el);
      });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const observe = () => mo.observe(document.body, OBSERVE_OPTIONS);
    const mo = new MutationObserver(schedule);
    const remeasure = () => {
      // Pause watching while the probe is in the page so our own measurement is not seen as a change.
      mo.disconnect();
      safe = readSafeAreaBottom();
      mo.takeRecords();
      observe();
      schedule();
    };
    schedule();
    observe();
    window.addEventListener('resize', remeasure);
    window.addEventListener('orientationchange', remeasure);
    return () => {
      mo.disconnect();
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('orientationchange', remeasure);
      if (raf) cancelAnimationFrame(raf);
      restoreAll();
    };
  }, [active]);
}
