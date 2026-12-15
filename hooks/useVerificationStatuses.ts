import { useEffect, useMemo, useState } from 'react';
import { fetchVerificationStatuses } from '../services/verificationBadgeService';
import type { VerificationStatus } from '../utils/verificationBadges';
import { installVerificationBadgeMock } from '../utils/verificationBadgeMock';

/** Server-trusted verification status for a list of user ids. Unknown ids are simply absent (treated as not verified). */
export function useVerificationStatuses(ids: Array<string | null | undefined>): Record<string, VerificationStatus> {
  const key = useMemo(() => Array.from(new Set(ids.filter((x): x is string => typeof x === 'string' && !!x))).sort().join(','), [ids]);
  const [map, setMap] = useState<Record<string, VerificationStatus>>({});
  useEffect(() => {
    let live = true;
    installVerificationBadgeMock();
    const list = key ? key.split(',') : [];
    if (!list.length) { setMap({}); return; }
    fetchVerificationStatuses(list).then((m) => { if (live) setMap(m); }).catch(() => { if (live) setMap({}); });
    return () => { live = false; };
  }, [key]);
  return map;
}

export function useVerificationStatus(id: string | null | undefined): VerificationStatus | undefined {
  const map = useVerificationStatuses(useMemo(() => [id], [id]));
  return id ? map[id] : undefined;
}
