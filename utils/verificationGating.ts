import { User } from '../types/models';
import { getAuthUser } from '../lib/authUser';
import { supabase } from '../lib/supabase';

export function isEmailVerified(user: User | null): boolean {
  if (!user) return false;
  return user.emailVerified === true;
}

export type GatedFeature =
  | 'send_message'
  | 'swipe'
  | 'create_listing'
  | 'boost_listing'
  | 'join_group'
  | 'create_group'
  | 'send_cold_message'
  | 'submit_application';

export function checkVerificationGate(
  user: User | null,
  feature: GatedFeature
): { allowed: boolean; reason?: string } {
  if (!user) return { allowed: false, reason: 'Not logged in' };

  if (!isEmailVerified(user)) {
    return {
      allowed: false,
      reason: 'Please verify your email to use this feature.',
    };
  }

  return { allowed: true };
}

export async function resendVerificationEmail(): Promise<boolean> {
  try {
    const { data: { user } } = await getAuthUser();
    if (user?.email) {
      await supabase.auth.resend({ type: 'signup', email: user.email });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function requireVerification(
  emailVerified: boolean | undefined,
  _actionName: string = 'this feature'
): boolean {
  return emailVerified !== false;
}
