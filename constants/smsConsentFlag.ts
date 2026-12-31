/**
 * Client feature flag for the Batch 2 Sign-up SMS consent block.
 * Default OFF: the SMS consent block on Sign up uses a [LEGAL PLACEHOLDER] until Legal approves
 * final wording and Twilio SMS launches post-launch.
 *
 * Set EXPO_PUBLIC_SMS_CONSENT_SIGNUP_ENABLED=true only after Legal approves final copy and Elon gives GO.
 */
import { noLicenseFlagValue } from './noLicenseFlags';

export const SMS_CONSENT_SIGNUP_FLAG_NAME = 'EXPO_PUBLIC_SMS_CONSENT_SIGNUP_ENABLED' as const;

export const SMS_CONSENT_SIGNUP_ENABLED: boolean = noLicenseFlagValue(
  process.env.EXPO_PUBLIC_SMS_CONSENT_SIGNUP_ENABLED,
  false,
);

export const SMS_CONSENT_LEGAL_PLACEHOLDER =
  '[LEGAL PLACEHOLDER — SMS consent wording pending Legal approval]';
