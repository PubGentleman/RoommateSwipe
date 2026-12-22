/**
 * Restore a wizard draft once (after the screen's own server data has loaded), then save it on every change.
 * The restored values and "restored = true" land in the same render, so the first save never writes the
 * blank initial state over the stored draft.
 */
import { useEffect, useRef, useState } from 'react';
import { loadWizardDraft, saveWizardDraft, clearWizardDraft, type WizardDraft } from '../utils/wizardDraft';

export function useWizardDraft<T>(opts: {
  name: string;
  userId: string | null | undefined;
  version: number;
  maxStep: number;
  /** True once the screen has loaded what is already saved on the server (the draft is applied on top). */
  ready: boolean;
  /** Turn drafts off (for example when editing an existing listing). */
  disabled?: boolean;
  step: number;
  data: T;
  onRestore: (d: WizardDraft<T>) => void;
}): { restored: boolean; clear: () => Promise<void>; pause: () => void } {
  const { name, userId, version, maxStep, ready, disabled, step, data, onRestore } = opts;
  const [restored, setRestored] = useState(false);
  const startedRef = useRef(false);
  const pausedRef = useRef(false);
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;

  useEffect(() => {
    if (disabled || !ready || !userId || startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;
    (async () => {
      const d = await loadWizardDraft<T>(name, userId, { version, maxStep });
      if (cancelled) return;
      if (d) onRestoreRef.current(d);
      setRestored(true);
    })();
    return () => { cancelled = true; startedRef.current = false; };
  }, [disabled, ready, userId, name, version, maxStep]);

  const json = JSON.stringify(data);
  useEffect(() => {
    if (disabled || !restored || !userId || pausedRef.current) return;
    saveWizardDraft(name, userId, step, JSON.parse(json), version);
  }, [disabled, restored, userId, name, version, step, json]);

  return {
    restored,
    /** Stop saving (call before finishing) and remove the stored draft. */
    clear: async () => { pausedRef.current = true; if (userId) await clearWizardDraft(name, userId); },
    pause: () => { pausedRef.current = true; },
  };
}
