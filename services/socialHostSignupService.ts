import { requirePersistedOnboardingStep } from '../utils/onboardingStep';
import { supabase } from '../lib/supabase';

/** Apply a new social account's chosen host role. Run once; never retries or assumes success. */
export async function applySocialHostSignup(userId: string, userData: Record<string, any>): Promise<void> {
  let result: any;
  try {
    const { setMyHostSetup } = await import('./accountSetupService');
    result = await setMyHostSetup({ role: 'host' });
    if (result && (result.error || result.success === false)) {
      throw new Error(result.error?.message || 'Host setup did not succeed.');
    }
  } catch (e: any) {
    userData.role = 'renter';
    console.warn('[Auth] Could not set host role for social sign-up; keeping renter role:', e?.message || e);
    return;
  }

  userData.role = 'host';
  // Production stores profile | plan | complete. RootNavigator shows host-type selection for a host at 'plan'.
  if (!userData.onboarding_step || userData.onboarding_step === 'profile') {
    try {
      const { data, error } = await supabase.from('users')
        .update({ onboarding_step: requirePersistedOnboardingStep('plan') })
        .eq('id', userId)
        .select('id');
      if (error) throw new Error(error.message || 'Onboarding step update failed.');
      if (!data || data.length === 0) throw new Error('Onboarding step update affected no rows.');
      userData.onboarding_step = 'plan';
    } catch (e: any) {
      console.warn('[Auth] Could not save host onboarding step for social sign-up:', e?.message || e);
    }
  }
}
