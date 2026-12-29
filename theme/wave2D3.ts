/**
 * Wave 2 Batch 1 D3 tokens (Dec 27 2026).
 * Shared by Host Dashboard & Listings, Saved / Matches / Interests, My Group, Billing,
 * Renter Onboarding, Settings and Notifications on mobile web, desktop web, iOS and Android.
 */
export const WAVE2_D3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  surface2: '#E4E6EB',
  hairline: 'rgba(17,17,17,0.08)',
  radius: 16,
  coral: '#FF5A4A',
  onCoral: '#111111',
  link: '#C62F28',
  coralTint: '#FFE9E6',
  ink: '#111111',
  ink2: '#4B5563',
  pi: '#FF5A4A',
  piTint: '#FFE9E6',
  minText: 14,
  minInput: 16,
  minTap: 44,
  desktopMaxWidth: 1200,
} as const;

export const WAVE2_D3_CARD = {
  backgroundColor: WAVE2_D3.card,
  borderRadius: WAVE2_D3.radius,
  borderWidth: 1,
  borderColor: WAVE2_D3.hairline,
} as const;

export const WAVE2_D3_STATUS = {
  success: { bg: '#E7F6EE', fg: '#166534' },
  warning: { bg: '#FFF1D6', fg: '#7A4B00' },
  neutral: { bg: '#F2F3F5', fg: '#111111' },
  danger: { bg: '#FEE2E2', fg: '#B91C1C' },
} as const;
