/** Label at the top of web Explore: the search the renter typed, else where they are looking, else their city. Never a hardcoded city. */
export function exploreLocationLabel(search: string, user: any): string {
  const q = (search || '').trim();
  if (q) return q.length > 40 ? `${q.slice(0, 40)}…` : q;
  const pd = user?.profileData || {};
  const hoods: string[] = (user?.preferred_neighborhoods || pd.preferred_neighborhoods || []).filter((x: any) => typeof x === 'string' && x.trim());
  const city: string = (pd.city || user?.city || '').toString().trim();
  const state: string = (pd.state || user?.state || '').toString().trim();
  if (hoods.length) return hoods.length > 1 ? `${hoods[0]} +${hoods.length - 1}` : hoods[0];
  if (city) return state && !city.includes(',') ? `${city}, ${state}` : city;
  const nb = (pd.neighborhood || user?.neighborhood || '').toString().trim();
  if (nb) return nb;
  return 'All locations';
}
