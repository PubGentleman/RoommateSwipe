/** Client view of feature flags. See supabase/functions/_shared/featureFlags.ts for the decision log. */
import { FEATURE_FLAG_DEFAULTS, OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED, GENDER_PREFERENCES_ENABLED } from '../supabase/functions/_shared/featureFlags.ts';
export { FEATURE_FLAG_DEFAULTS, OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED, GENDER_PREFERENCES_ENABLED };
export { MATCHING_FLAGS } from '../utils/matchingCore';
export { HOST_RENTER_BROWSE_ENABLED, HOST_PI_RANKING_ENABLED, AFFILIATE_PROGRAM_ENABLED } from './noLicenseFlags';
/** Rooms for rent (draft 195). Off unless EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED=true; Edge Functions use env ROOMS_FOR_RENT_ENABLED. */
export { ROOMS_FOR_RENT_ENABLED } from './roomsForRentFlag';
/** Sign-up SMS consent block (default OFF until Legal approves copy and Twilio launches). */
export { SMS_CONSENT_SIGNUP_ENABLED, SMS_CONSENT_SIGNUP_FLAG_NAME } from './smsConsentFlag';
