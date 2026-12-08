import { describe, it, expect, vi } from 'vitest';
import { runUndo, undoRefusalMessage } from '../utils/undoFlow';

const steps = (serverUndo: () => Promise<unknown>) => ({
  serverUndo,
  consumeRewind: vi.fn(async () => {}),
  decrementSwipeCount: vi.fn(async () => {}),
  stepBack: vi.fn(),
});

describe('native undo: the server decides (Dec 7 2026)', () => {
  it('server refuses (daily limit) -> nothing happens locally: no rewind spent, no counter change, card does not step back', async () => {
    const s = steps(async () => { throw new Error('Daily undo limit reached'); });
    const r = await runUndo(s);
    expect(r).toEqual({ ok: false, message: 'Daily undo limit reached' });
    expect(s.consumeRewind).not.toHaveBeenCalled();
    expect(s.decrementSwipeCount).not.toHaveBeenCalled();
    expect(s.stepBack).not.toHaveBeenCalled();
  });
  it('"Nothing to undo" and "Undo is not available yet." are refusals too', async () => {
    for (const msg of ['Nothing to undo', 'Undo is not available yet.', 'network request failed']) {
      const s = steps(async () => { throw new Error(msg); });
      expect((await runUndo(s)).ok).toBe(false);
      expect(s.stepBack).not.toHaveBeenCalled();
      expect(s.consumeRewind).not.toHaveBeenCalled();
    }
  });
  it('server accepts -> rewind spent, counter decremented, card steps back (in that order, after the server)', async () => {
    const order: string[] = [];
    const s = {
      serverUndo: async () => { order.push('server'); return { recipient_id: 'x' }; },
      consumeRewind: async () => { order.push('rewind'); },
      decrementSwipeCount: async () => { order.push('count'); },
      stepBack: () => { order.push('back'); },
    };
    expect(await runUndo(s)).toEqual({ ok: true });
    expect(order).toEqual(['server', 'rewind', 'count', 'back']);
  });
  it('messages are short and plain', () => {
    expect(undoRefusalMessage(new Error('Nothing to undo'))).toBe('There is nothing to undo right now.');
    expect(undoRefusalMessage(null)).toMatch(/Could not undo/);
    expect(undoRefusalMessage(new Error('x'.repeat(300)))).toMatch(/Could not undo/);
  });
  it('the screen has no local-storage fallback any more', async () => {
    const fs = await import('fs');
    const src = fs.readFileSync(new URL('../screens/renter/RoommatesScreen.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/removeFromSwipeHistory/);
    expect(src).not.toMatch(/undoLastSwipeAsync/);
    expect(src).toMatch(/runUndo\(/);
  });
});
