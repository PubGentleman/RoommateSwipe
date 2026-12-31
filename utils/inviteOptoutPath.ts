export function isInviteOptoutPath(path: string | null | undefined): boolean {
  return typeof path === 'string' && /^\/invite-optout\/?$/i.test(path);
}
