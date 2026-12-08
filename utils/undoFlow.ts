/**
 * Undo of the last swipe. The server is the only authority: if it refuses (nothing to undo, daily limit, not available, offline), nothing is
 * undone locally, no rewind is spent, the swipe counter is untouched and the card does not step back.
 * (Before Dec 7 2026 a server refusal fell through to a local-storage undo and the app still stepped back and used up a rewind.)
 */
export type UndoOutcome = { ok: true } | { ok: false; message: string };

export interface UndoSteps {
  /** Calls the server (undo_last_swipe). Must throw when the server refuses. */
  serverUndo: () => Promise<unknown>;
  /** Only runs after the server accepted. */
  consumeRewind: () => Promise<unknown>;
  decrementSwipeCount: () => Promise<unknown>;
  stepBack: () => void;
}

export function undoRefusalMessage(err: unknown): string {
  const m = typeof (err as any)?.message === 'string' ? (err as any).message.trim() : '';
  if (!m) return 'Could not undo that swipe. Please try again.';
  if (/nothing to undo/i.test(m)) return 'There is nothing to undo right now.';
  return m.length > 140 ? 'Could not undo that swipe. Please try again.' : m;
}

export async function runUndo(steps: UndoSteps): Promise<UndoOutcome> {
  try {
    await steps.serverUndo();
  } catch (err) {
    return { ok: false, message: undoRefusalMessage(err) };
  }
  await steps.consumeRewind();
  await steps.decrementSwipeCount();
  steps.stepBack();
  return { ok: true };
}
