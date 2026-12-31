/**
 * Designer A1 "Clean Marketplace" (Apartment Card) and R1 "Clean Profile" (Roommate Card), Dec 27 2026.
 * Source: /home/box/shared/roommateswipe/card-redesign-1227/CARD-REDESIGN-SPEC.md + renders/apartment-A1.png, renders/roommate-R1.png.
 * Visual tokens only. Shared by mobile web, desktop web, native iOS and native Android card components.
 */
export const CARD_A1R1 = {
  canvas: '#F2F3F5',
  surface: '#FFFFFF',
  hairline: '#E4E6EB',
  hairlineSoft: '#ECEDEF',
  ink: '#111111',
  inkSecondary: '#374151',
  inkMuted: '#4A4F55',
  coral: '#FF5A4A',
  onCoral: '#111111',
  coralText: '#C62F28',
  coralTint: '#FFF0EE',
  amber: '#FFB000',
  amberTint: '#FFF8EB',
  amberBorder: '#F3D9A4',
  amberInk: '#7A4100',
  superTint: '#FFF1D6',
  dealGreen: '#166534',
  dealStripBg: '#F8F9FA',
  dealStripBorder: 'rgba(17,17,17,0.06)',
  neutralBtn: '#F2F3F5',
  outlineBorder: '#D1D5DB',
  frosted: 'rgba(255,255,255,0.93)',
  photoBtn: 'rgba(255,255,255,0.94)',
  counterBg: 'rgba(17,17,17,0.78)',
  radius: 16,
  tileRadius: 12,
  buttonRadius: 12,
  minText: 14,
  tapTarget: 44,
  buttonHeight: 46,
} as const;

/** Feather icon for an apartment fact chip label (A1 icon + text flow). */
export function factChipIcon(label: string): string {
  const l = String(label || '').toLowerCase();
  if (l.includes('lease') || l.includes('month-to-month')) return 'calendar';
  if (l.includes('utilities')) return 'zap';
  if (l.includes('elevator')) return 'arrow-up';
  if (l.includes('doorman')) return 'shield';
  if (l.includes('furnished')) return 'home';
  if (l.includes('host lives')) return 'user';
  if (l.includes('sublet')) return 'repeat';
  if (l.includes('laundry')) return 'wind';
  if (l.includes('dishwasher')) return 'disc';
  if (l.includes('gym')) return 'activity';
  if (l.includes('pet')) return 'heart';
  return 'check';
}

/** Feather icon for a roommate lifestyle / profile tag label (R1 icon + text flow). */
export function roommateTagIcon(label: string): string {
  const l = String(label || '').toLowerCase();
  if (l.startsWith('wants:')) return 'map-pin';
  if (l.startsWith('cleanliness')) return 'star';
  if (l.startsWith('sleep')) return 'moon';
  if (l.startsWith('smoking')) return 'slash';
  if (l.startsWith('pets')) return 'heart';
  if (l.startsWith('guests')) return 'users';
  if (l.startsWith('noise')) return 'volume-2';
  if (l.includes('early riser') || l.includes('night owl')) return 'sun';
  if (l.includes('quiet')) return 'volume-1';
  if (l.includes('boosted')) return 'trending-up';
  return 'tag';
}
