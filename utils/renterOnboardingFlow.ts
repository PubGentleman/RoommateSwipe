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

 // The latest intent chosen in this session, so going back from step 2 changes the next route immediately.
let latestIntent: { userId: string; searchType: string } | null = null;
export function rememberRenterIntent(userId: string, searchType: string) {
  latestIntent = { userId, searchType };
}
export function lastChosenRenterIntent(userId: string): string | null {
  return latestIntent && latestIntent.userId === userId ? latestIntent.searchType : null;
}
