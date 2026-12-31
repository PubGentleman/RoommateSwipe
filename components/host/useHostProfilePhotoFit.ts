import { useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions, type View } from 'react-native';

type Rect = { y: number; height: number; width: number };
function measure(node: any): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node) { resolve(null); return; }
    if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
      const r = node.getBoundingClientRect();
      resolve({ y: r.top, height: r.height, width: r.width });
    } else if (typeof node.measureInWindow === 'function') {
      node.measureInWindow((_x: number, y: number, width: number, height: number) => resolve({ y, width, height }));
    } else resolve(null);
  });
}

export function useHostProfilePhotoFit(active: boolean, deps: string) {
  const { width, height } = useWindowDimensions();
  const short = height < 667;
  const photoRef = useRef<View>(null);
  const summaryRef = useRef<View>(null);
  const footerRef = useRef<View>(null);
  const [photoHeight, setPhotoHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!active || !short) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const update = async () => {
      const [photo, summary, footer] = await Promise.all([
        measure(photoRef.current), measure(summaryRef.current), measure(footerRef.current),
      ]);
      if (cancelled || !photo || !summary || !footer) return;
      let photoTop = photo.y;
      let footerTop = footer.y;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        let scrolled = window.scrollY || 0;
        let parent = (photoRef.current as any)?.parentElement as HTMLElement | null;
        while (parent) { scrolled += parent.scrollTop || 0; parent = parent.parentElement; }
        photoTop += scrolled;
        const el = footerRef.current as any as HTMLElement;
        const bottom = parseFloat(window.getComputedStyle(el).bottom || '0') || 0;
        // Use the footer's sticky position, even if the current content ends above it.
        const scrollParent = (() => {
          let p = el.parentElement;
          while (p) {
            const s = window.getComputedStyle(p);
            if (/(auto|scroll)/.test(s.overflowY)) return p;
            p = p.parentElement;
          }
          return null;
        })();
        const scrollerBottom = scrollParent
          ? Math.min(window.innerHeight, scrollParent.getBoundingClientRect().bottom)
          : window.innerHeight;
        footerTop = scrollerBottom - bottom - footer.height;
      }
      const summaryHeight = summary.y + summary.height - (photo.y + photo.height);
      const normal = width >= 1024 ? photo.width : photo.width * 5 / 4;
      const next = Math.floor(Math.max(200, Math.min(normal, footerTop - photoTop - summaryHeight - 4)));
      setPhotoHeight((prev) => prev !== null && Math.abs(prev - next) < 1 ? prev : next);
    };
    const schedule = () => { timers.push(setTimeout(() => { void update(); }, 0)); };
    schedule();
    timers.push(setTimeout(() => { void update(); }, 300));
    let observer: ResizeObserver | null = null;
    if (Platform.OS === 'web' && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(schedule);
      for (const n of [summaryRef.current, footerRef.current]) if (n) observer.observe(n as any);
    }
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      observer?.disconnect();
    };
  }, [active, short, width, height, deps]);

  return { short, photoRef, summaryRef, footerRef, photoHeight: photoHeight ?? 200 };
}
