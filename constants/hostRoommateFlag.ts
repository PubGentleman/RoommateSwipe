/**
 * Client switch for the host roommate profile (see supabase/functions/_shared/hostRoommate.ts).
 * Default comes from the shared constant (false until draft 191 is applied). A build can turn it on with
 * EXPO_PUBLIC_HOST_ROOMMATE_PROFILE_ENABLED=true (literal read so Expo inlines it; only 'true' / 'false' are honored).
 */
import { HOST_ROOMMATE_PROFILE_ENABLED as SHARED_DEFAULT } from '../supabase/functions/_shared/featureFlags.ts';
import { noLicenseFlagValue } from './noLicenseFlags';

export const HOST_ROOMMATE_PROFILE_ENABLED: boolean = noLicenseFlagValue(process.env.EXPO_PUBLIC_HOST_ROOMMATE_PROFILE_ENABLED, SHARED_DEFAULT);
