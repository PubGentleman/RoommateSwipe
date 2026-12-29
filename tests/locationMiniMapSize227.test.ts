import fs from 'fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { observeMiniMapWidth } from '../utils/observeMiniMapWidth';

afterEach(() => vi.unstubAllGlobals());

describe('mini map web sizing', () => {
  it('measures immediately, survives replacement of the map element, and cleans up', () => {
    let callback = () => {};
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { callback = cb; }
      observe = observe;
      disconnect = disconnect;
    });
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    let map: { offsetWidth: number } | null = { offsetWidth: 594 };
    const root = { offsetWidth: 594, querySelector: () => map };
    const update = vi.fn();
    const stop = observeMiniMapWidth(root as unknown as HTMLElement, update);
    expect(update).toHaveBeenLastCalledWith(594);
    expect(observe).toHaveBeenCalledWith(root);

    map = { offsetWidth: 594 };
    callback();
    expect(update).toHaveBeenLastCalledWith(594);

    map = { offsetWidth: 324 };
    callback();
    expect(update).toHaveBeenLastCalledWith(324);

    map = { offsetWidth: 390 };
    win.dispatchEvent(new Event('resize'));
    expect(update).toHaveBeenLastCalledWith(390);

    map = { offsetWidth: 0 };
    root.offsetWidth = 0;
    const count = update.mock.calls.length;
    callback();
    expect(update).toHaveBeenCalledTimes(count);

    stop();
    expect(disconnect).toHaveBeenCalled();
    map = { offsetWidth: 500 };
    win.dispatchEvent(new Event('resize'));
    expect(update).toHaveBeenCalledTimes(count);
  });

  it('observes the stable wrapper in the shared mini map', () => {
    const src = fs.readFileSync('components/listingDetail/LocationMiniMap.tsx', 'utf8');
    expect(src).toContain('return observeMiniMapWidth(mapRoot.current as unknown as HTMLElement');
    expect(src).toContain('ref={mapRoot}');
  });
});
