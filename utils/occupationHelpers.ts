export const OCCUPATION_CATEGORIES: Record<string, string[]> = {
  Tech: ['Software Engineer', 'Product Manager', 'Designer', 'Data Scientist', 'DevOps', 'IT Support'],
  Finance: ['Banker', 'Analyst', 'Accountant', 'Trader', 'Consultant', 'Auditor'],
  Healthcare: ['Doctor', 'Nurse', 'Therapist', 'Pharmacist', 'Dentist', 'Researcher'],
  Education: ['Teacher', 'Professor', 'Tutor', 'Researcher', 'Administrator'],
  Creative: ['Writer', 'Photographer', 'Filmmaker', 'Musician', 'Artist', 'Marketing'],
  Service: ['Bartender', 'Server', 'Chef', 'Retail', 'Driver', 'Hospitality'],
  Trades: ['Electrician', 'Plumber', 'Carpenter', 'Mechanic', 'Construction'],
  Other: ['Student', 'Freelancer', 'Self-Employed', 'Unemployed', 'Retired'],
};

const ALL_PRESET_OCCUPATIONS = new Set(Object.values(OCCUPATION_CATEGORIES).flat().map((o) => o.toLowerCase()));

export function classifySavedOccupation(occ: string | null | undefined): { selected: string; custom: string } {
  const clean = String(occ ?? '').trim();
  if (!clean) return { selected: '', custom: '' };
  if (ALL_PRESET_OCCUPATIONS.has(clean.toLowerCase())) {
    const canonical = Object.values(OCCUPATION_CATEGORIES).flat().find((o) => o.toLowerCase() === clean.toLowerCase()) || clean;
    return { selected: canonical, custom: '' };
  }
  return { selected: '', custom: clean };
}
