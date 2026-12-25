/**
 * Birthday gate (screens/auth/BirthdayGateScreen.tsx): which birthday to mirror into LOCAL user state after the server answers.
 * 'ok'          -> the server just saved the submitted date.
 * 'already_set' -> a birthday is already on file (e.g. the first Confirm saved it but the screen did not advance). Use the stored
 *                  date when it can be read, otherwise the submitted one, so the gate lifts instead of showing an error.
 * Anything else ('under_18', 'invalid', unknown) -> null: local state is not changed.
 * This never writes users.birthday; the server stays the only writer (set once).
 */
export function birthdayForLocalState(
  result: string | null | undefined,
  submitted: string,
  storedOnFile?: string | null,
): string | null {
  const typed = String(submitted || '').trim();
  if (result === 'ok') return typed || null;
  if (result === 'already_set') {
    const stored = String(storedOnFile || '').trim();
    return stored || typed || null;
  }
  return null;
}
