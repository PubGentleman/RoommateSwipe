/**
 * Native helper: scroll the registered detail ScrollView so a node sits near the top.
 * ScrollViews register their scroll ref and content node while mounted (see ExploreScreen detail sheet).
 */
import { findNodeHandle, UIManager } from 'react-native';

interface Registered { scroll: any; inner: () => any }
const registered = new Set<Registered>();

export function registerScrollContainer(scroll: any, inner: () => any): () => void {
  const r = { scroll, inner };
  registered.add(r);
  return () => { registered.delete(r); };
}

export function scrollNearestAncestor(node: any, _windowY: number, offset = 12): void {
  const nodeTag = findNodeHandle(node);
  if (nodeTag == null) return;
  for (const r of registered) {
    const inner = r.inner();
    const innerTag = inner != null ? findNodeHandle(inner) : null;
    if (innerTag == null || !r.scroll?.scrollTo) continue;
    try {
      UIManager.measureLayout(
        nodeTag,
        innerTag,
        () => {},
        (_x: number, y: number) => { r.scroll.scrollTo({ y: Math.max(0, y - offset), animated: true }); },
      );
      return;
    } catch { /* try next */ }
  }
}
