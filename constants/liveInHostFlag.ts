/**
 * Client switch for live-in host matching (see supabase/functions/_shared/liveInHost.ts).
 * Default comes from the shared constant (false until draft 192 is applied). A build can turn it on with
 * EXPO_PUBLIC_LIVE_IN_HOST_MATCHING_ENABLED=true (literal read so Expo inlines it; only 'true' / 'false' are honored).
 */
import { LIVE_IN_HOST_MATCHING_ENABLED as SHARED_DEFAULT } from '../supabase/functions/_shared/featureFlags.ts';
import { noLicenseFlagValue } from './noLicenseFlags';

export const LIVE_IN_HOST_MATCHING_ENABLED: boolean = noLicenseFlagValue(process.env.EXPO_PUBLIC_LIVE_IN_HOST_MATCHING_ENABLED, SHARED_DEFAULT);
