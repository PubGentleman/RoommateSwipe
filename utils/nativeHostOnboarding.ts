// Resume marker stored in the existing users.privacy_settings JSON. No schema change.
export const NATIVE_HOST_ONBOARDING_PENDING = 'native_host_onboarding_pending';

export function nativeHostOnboardingPending(u: { privacySettings?: unknown } | null | undefined): boolean {
  const p = u?.privacySettings;
  return !!p && typeof p === 'object' && !Array.isArray(p) && (p as Record<string, unknown>)[NATIVE_HOST_ONBOARDING_PENDING] === true;
}

export async function setNativeHostOnboardingPending(userId: string, pending: boolean): Promise<Record<string, unknown>> {
  const { supabase } = await import('../lib/supabase');
  const { fetchMyUserRow } = await import('../lib/publicColumns');
  const { data } = await fetchMyUserRow();
  if (!data) throw new Error('Could not save. Please try again.');
  const current = (data as any).privacy_settings;
  const merged: Record<string, unknown> = current && typeof current === 'object' && !Array.isArray(current) ? { ...current } : {};
  if (pending) merged[NATIVE_HOST_ONBOARDING_PENDING] = true;
  else delete merged[NATIVE_HOST_ONBOARDING_PENDING];
  const { error } = await supabase.from('users').update({ privacy_settings: merged }).eq('id', userId);
  if (error) throw new Error(error.message);
  return merged;
}
