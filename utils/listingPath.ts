/** Listing id from the browser URL (/listing/<id>), used when route params are not hydrated yet on a direct load. */
export function listingIdFromPath(pathname?: string | null): string | undefined {
  const m = String(pathname || '').match(/\/listing\/([^/?#]+)/);
  const id = m ? decodeURIComponent(m[1]) : '';
  return id && id !== 'groups' ? id : undefined;
}

