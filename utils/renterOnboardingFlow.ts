/** Renter onboarding continuation while users.onboarding_step is still 'profile'. */
export function isWholeApartmentSearch(searchType: string | null | undefined): boolean {
  return searchType === 'entire_apartment';
}

export function nextAfterProfileWizard(searchType: string | null | undefined): 'WebRoommateOnboarding' | 'WebPlaceSeekerOnboarding' {
  return isWholeApartmentSearch(searchType) ? 'WebPlaceSeekerOnboarding' : 'WebRoommateOnboarding';
}

export function nextAfterLifestyle(): 'WebPlaceSeekerOnboarding' {
  return 'WebPlaceSeekerOnboarding';
}

export function nextAfterApartmentPrefs(): 'WebOccupationPicker' {
  return 'WebOccupationPicker';
}

export function nextAfterOccupation(): 'WebProfileQuestionnaire' {
  return 'WebProfileQuestionnaire';
}
