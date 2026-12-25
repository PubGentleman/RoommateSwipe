import { useEffect, useRef, useState } from 'react';

/**
 * iOS can leave an invisible, touch-blocking modal layer when a <Modal> is unmounted while it is still visible
 * (for example `{open ? <Modal visible .../> : null}` closed by setting `open` to null). That stuck layer can swallow
 * taps on the bottom tab bar.
 *
 * Returns true while `open` is true and for `delayMs` after it turns false, so the Modal gets `visible={false}` first
 * and is only unmounted after its dismiss animation has finished.
 */
export function useKeepMountedWhileClosing(open: boolean, delayMs = 450): boolean {
  const [mounted, setMounted] = useState(open);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (open) {
      setMounted(true);
      return;
    }
    timer.current = setTimeout(() => setMounted(false), delayMs);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [open, delayMs]);
  return open || mounted;
}

/** Keep the last non-null value around while a closing modal finishes dismissing. */
export function useLastPresent<T>(value: T | null | undefined): T | null {
  const ref = useRef<T | null>(value ?? null);
  if (value != null) ref.current = value;
  return value ?? ref.current;
}
