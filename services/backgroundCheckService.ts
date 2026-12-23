import { supabase } from '../lib/supabase'
import { withTimeout } from '../utils/asyncHelpers';
import { ENHANCED_CHECK_ENABLED } from '../constants/verification';

export interface BackgroundCheckBadge {
  status: 'approved' | 'pending' | 'processing' | 'declined' | 'none'
  identityVerified: boolean
  /** Legal A3: always false — an ID check says nothing about criminal history. Kept for type compat. */
  criminalClear: false
  /** Legal A3: never populated. */
  creditScoreRange?: undefined
  checkType: 'standard' | 'premium'
  expiresAt?: string
}

export const startBackgroundCheck = async (
  checkType: 'standard' | 'premium' = 'standard'
): Promise<{ linkToken: string | null; shareableUrl: string | null; checkId: string; idvId: string; sandbox?: boolean }> => {
  // Legal A3: the "Enhanced"/premium tier is disabled; only the identity check can start.
  if (checkType === 'premium' && !ENHANCED_CHECK_ENABLED) checkType = 'standard'
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-background-check', {
    body: { checkType },
  }),
    30000,
    'create-background-check'
  )

  if (error) {
    const msg = String(error.message || '');
    if (/non-2xx|not configured|persona|503|500|failed to send/i.test(msg)) {
      throw new Error('ID verification is temporarily unavailable. Please try again later.');
    }
    throw new Error(msg || 'Failed to start ID verification');
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export const getMyBackgroundCheck = async (userId: string): Promise<BackgroundCheckBadge> => {
  if (!userId) return { status: 'none', identityVerified: false, criminalClear: false, checkType: 'standard' }

  const { data } = await supabase
    .from('background_checks')
    .select('id, user_id, status, provider, identity_verified, check_type, expires_at, created_at, completed_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data) return { status: 'none', identityVerified: false, criminalClear: false, checkType: 'standard' }

  return {
    status: data.status,
    identityVerified: data.identity_verified,
    criminalClear: false,
    checkType: data.check_type,
    expiresAt: data.expires_at,
  }
}

export const getUserBackgroundBadge = async (userId: string): Promise<BackgroundCheckBadge | null> => {
  const { data } = await supabase
    .from('public_background_badges')
    .select('id, user_id, status, identity_verified, check_type, expires_at, created_at')
    .eq('user_id', userId)
    .maybeSingle()

  if (!data) return null

  return {
    status: data.status,
    identityVerified: data.identity_verified,
    criminalClear: false,
    checkType: data.check_type,
    expiresAt: data.expires_at,
  }
}

export const pollVerificationStatus = async (idvId: string): Promise<BackgroundCheckBadge> => {
  const { data } = await supabase
    .from('background_checks')
    .select('id, user_id, status, provider, identity_verified, check_type, expires_at, created_at, completed_at')
    .eq('provider_inquiry_id', idvId)
    .maybeSingle()

  if (!data) return { status: 'pending', identityVerified: false, criminalClear: false, checkType: 'standard' }

  return {
    status: data.status,
    identityVerified: data.identity_verified,
    criminalClear: false,
    checkType: data.check_type,
    expiresAt: data.expires_at,
  }
}
