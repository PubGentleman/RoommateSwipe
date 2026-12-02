/** Client view of feature flags. See supabase/functions/_shared/featureFlags.ts for the decision log. */
import { FEATURE_FLAG_DEFAULTS, OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED, GENDER_PREFERENCES_ENABLED } from '../supabase/functions/_shared/featureFlags.ts';
export { FEATURE_FLAG_DEFAULTS, OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED, GENDER_PREFERENCES_ENABLED };
export { MATCHING_FLAGS } from '../utils/matchingCore';
export { HOST_RENTER_BROWSE_ENABLED, HOST_PI_RANKING_ENABLED, AFFILIATE_PROGRAM_ENABLED } from './noLicenseFlags';
