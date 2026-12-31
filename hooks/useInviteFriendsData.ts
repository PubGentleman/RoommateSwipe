import { useCallback, useEffect, useRef, useState } from 'react';
import { getMyReferralsOverview, type ReferralsOverview } from '../services/profileBoostGrantsService';

export const INVITE_LOAD_TIMEOUT_MS = 10000;

export type InviteLoadState = 'loading' | 'ready' | 'error' | 'unavailable';

export function inviteLoadState(overview: ReferralsOverview | null, loading: boolean): InviteLoadState {
  if (!overview?.error && overview?.available && typeof overview.code === 'string' && overview.code.trim()) return 'ready';
  if (loading) return 'loading';
  if (!overview || overview.error) return 'error';
  return 'unavailable';
}

type State = { userId: string | null; overview: ReferralsOverview | null; loading: boolean };

/** Invite screen data: bounded wait, stale-response protection, and isolation between accounts. */
export function useInviteFriendsData(userId: string | null, authLoading = false) {
  const [state, setState] = useState<State>({ userId, overview: null, loading: true });
  const sequence = useRef(0);
  const cancelPending = useRef<(() => void) | null>(null);
  const currentUser = useRef(userId);
  currentUser.current = userId;

  const refresh = useCallback(async (options?: { background?: boolean }) => {
    const background = options?.background === true;
    const id = ++sequence.current;
    cancelPending.current?.();
    cancelPending.current = null;
    if (!userId) {
      setState({ userId: null, overview: null, loading: authLoading });
      return;
    }
    setState((prev) => {
      const keep = background && prev.userId === userId && inviteLoadState(prev.overview, false) === 'ready' ? prev.overview : null;
      return { userId, overview: keep, loading: !keep };
    });
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = (result: ReferralsOverview | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (id === sequence.current && currentUser.current === userId) {
          cancelPending.current = null;
          setState((prev) => {
            const failed = !result || !!result.error;
            if (failed && background && prev.userId === userId && inviteLoadState(prev.overview, false) === 'ready') {
              return { ...prev, loading: false };
            }
            return {
              userId,
              loading: false,
              overview: failed
                ? { available: false, error: true, code: '', link: '', friends: [], boostsEarned: 0, invitedByLinked: false, canEnterCodeLate: false, lateEntryUntil: null }
                : result,
            };
          });
        }
        resolve();
      };
      const timer = setTimeout(() => finish(null), INVITE_LOAD_TIMEOUT_MS);
      // Cancellation must not write an error for the request being cancelled.
      cancelPending.current = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      Promise.resolve().then(() => getMyReferralsOverview()).then(
        (result) => finish(result),
        () => finish(null),
      );
    });
  }, [userId, authLoading]);

  useEffect(() => {
    void refresh();
    return () => {
      ++sequence.current;
      cancelPending.current?.();
      cancelPending.current = null;
    };
  }, [refresh]);

  const matching = state.userId === userId && !!userId;
  const loading = matching ? state.loading : (!!userId || authLoading);
  const overview = matching ? state.overview : null;
  return { overview, loading, refresh, status: inviteLoadState(overview, loading) };
}
