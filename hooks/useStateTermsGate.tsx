import React, { useCallback, useRef, useState } from 'react';
import StateTermsModal from '../components/StateTermsModal';
import type { StateListingTerms } from '../constants/stateTerms';
import { stateTermsNeededForSave, type StateTermsCheckInput } from '../services/stateTermsService';

/**
 * Gate a publish behind the per-state listing terms pop-up.
 *   if (!(await ensureStateTerms({ listingState, publishing: true, ... }))) return; // pop-up open, or host cancelled
 * Render {stateTermsModal} once in the screen.
 */
export function useStateTermsGate(role?: string | null) {
  const [terms, setTerms] = useState<StateListingTerms | null>(null);
  const pendingRef = useRef<(() => void | Promise<void>) | null>(null);
  const resolveRef = useRef<((ok: boolean) => void) | null>(null);

  const ensureStateTerms = useCallback(async (
    input: Omit<StateTermsCheckInput, 'role'>,
    continuePublish?: () => void | Promise<void>,
  ): Promise<boolean> => {
    let needed: StateListingTerms | null = null;
    try {
      needed = await stateTermsNeededForSave({ ...input, role });
    } catch {
      needed = null; // the server trigger still enforces once draft 197 is applied
    }
    if (!needed) return true;
    pendingRef.current = continuePublish ?? null;
    setTerms(needed);
    return false;
  }, [role]);

  const onCancel = useCallback(() => {
    pendingRef.current = null;
    setTerms(null);
    resolveRef.current?.(false);
    resolveRef.current = null;
  }, []);

  const onAccepted = useCallback(async () => {
    const next = pendingRef.current;
    pendingRef.current = null;
    setTerms(null);
    if (next) await next();
  }, []);

  const stateTermsModal = (
    <StateTermsModal terms={terms} onCancel={onCancel} onAccepted={onAccepted} />
  );

  return { ensureStateTerms, stateTermsModal };
}
