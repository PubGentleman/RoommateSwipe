import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Height of the on-screen keyboard overlapping a mobile web chat (iOS Safari overlays, rather than resizes, the page). */
export function useWebChatKeyboard(enabled: boolean): number {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) {
      setOverlap(0);
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const hidden = window.innerHeight - vv.height - vv.offsetTop;
      setOverlap(typing && vv.scale <= 1.01 && hidden > 80 ? Math.round(hidden) : 0);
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
  return overlap;
}
