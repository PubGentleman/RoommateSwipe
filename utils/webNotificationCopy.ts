/**
 * Web notification text (QA batch 2, Dec 22 2026). The database stores generic bodies
 * ("You matched with someone!") and push bodies written for the phone ("Open Rhome to see who sent you interest").
 * On the website we show the person's name when it is known, and web wording otherwise.
 */
export function webNotificationText(n: { body?: string | null; title?: string | null; message?: string | null; type?: string | null }, names: Record<string, string> = {}): string {
  const raw = String(n.body || n.title || n.message || 'Notification');
  const d: any = (n as any).data || (n as any).metadata || {};
  const otherId = d.other_user_id || d.otherUserId || d.sender_id || d.senderId || d.from_user_id || d.fromUserId || d.matched_user_id;
  const name = (otherId && names[String(otherId)]) || d.other_user_name || d.sender_name || d.name || '';
  if (/^You matched with someone!?/i.test(raw)) {
    return name ? raw.replace(/someone/i, String(name)) : raw;
  }
  if (/^Open Rhome to see who sent you interest\.?$/i.test(raw.trim())) return name ? `${name} sent you interest. Open it to see.` : 'Someone sent you interest. Open your matches to see who.';
  if (/^Open Rhome to see who is interested\.?$/i.test(raw.trim())) return 'Someone is interested in your listing. Open your inquiries to see who.';
  if (/^Open Rhome to /i.test(raw)) return raw.replace(/^Open Rhome to /i, 'Open this to ').replace(/^Open this to see/, 'See');
  return raw;
}

/** User ids whose names a notification list needs (match / interest notifications with generic text). */
export function notificationNameIds(items: any[]): string[] {
  const ids = new Set<string>();
  for (const n of items || []) {
    const raw = String(n?.body || '');
    if (!/someone|Open Rhome/i.test(raw)) continue;
    const d = n?.data || n?.metadata || {};
    const id = d.other_user_id || d.otherUserId || d.sender_id || d.senderId || d.from_user_id || d.fromUserId || d.matched_user_id;
    if (id) ids.add(String(id));
  }
  return [...ids];
}
