import { useEffect, useMemo, useState } from 'react';
import { initialMediaUrls, resolveMediaUrls, MediaBucket, MediaRef } from '../services/signedMediaService';

/** Signed URLs for private chat media, in the same order as `refs`. The first value is the cached or legacy URL, then the signed one replaces it. */
export function useSignedMediaUrls(bucket: MediaBucket, refs: MediaRef[]): string[] {
  const sig = JSON.stringify(refs.map((r) => [r.path ?? '', r.url ?? '']));
  const stableRefs = useMemo(() => refs, [sig]);
  const [urls, setUrls] = useState<string[]>(() => initialMediaUrls(bucket, stableRefs));
  useEffect(() => {
    let alive = true;
    setUrls(initialMediaUrls(bucket, stableRefs));
    resolveMediaUrls(bucket, stableRefs).then((u) => { if (alive) setUrls(u); });
    return () => { alive = false; };
  }, [bucket, sig]);
  return urls;
}
