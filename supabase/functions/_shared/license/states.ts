/**
 * What each supported metro's licensing state offers for lookup (researched Nov 30 2026 over the
 * box's own network; "to be verified" = not tested end-to-end and terms of use not reviewed by
 * counsel). The 11 metros (Legal A4): New York (+Yonkers, White Plains), Los Angeles, San Francisco,
 * Chicago, Miami, Boston, Seattle, Austin, Denver, Houston, Atlanta → 9 states.
 * Only NY is automated in this build; every other state goes to the manual-review queue.
 */
export type LookupKind = 'socrata_api' | 'rest_api' | 'bulk_file' | 'web_form';

export interface StateLookup {
  state: string; metros: string[]; regulator: string; kinds: LookupKind[]; automatedInBuild: boolean;
  sources: Array<{ label: string; url: string }>; notes: string;
}

export const STATE_LOOKUPS: StateLookup[] = [
  { state: 'NY', metros: ['New York', 'Yonkers', 'White Plains'], regulator: 'NY Department of State, Division of Licensing Services', kinds: ['socrata_api', 'web_form'], automatedInBuild: true,
    sources: [
      { label: 'Active Real Estate Salespersons and Brokers (yg7h-zjbf)', url: 'https://data.ny.gov/resource/yg7h-zjbf.json' },
      { label: 'Active Real Estate Offices (nsde-gcv2)', url: 'https://data.ny.gov/resource/nsde-gcv2.json' },
      { label: 'SODA metadata (fields, rowsUpdatedAt)', url: 'https://data.ny.gov/api/views/yg7h-zjbf.json' },
    ],
    notes: 'Active licensees only (no status column): absent = expired/inactive/suspended/typo. Matches number, holder name, class, expiry, firm (business_name). Live smoke test passed Nov 30 2026 ~6:13 PM ET (read-only GETs; dataset rowsUpdatedAt 6:02 PM ET same day).' },
  { state: 'CA', metros: ['Los Angeles', 'San Francisco'], regulator: 'California Department of Real Estate (DRE)', kinds: ['bulk_file', 'web_form'], automatedInBuild: false,
    sources: [
      { label: 'Examinee/Licensee List Data Files (Licensee List ZIP, updated daily)', url: 'https://www.dre.ca.gov/Licensees/ExamineeLicenseeListDataFiles.html' },
      { label: 'RE 776 record format', url: 'https://www.dre.ca.gov/files/pdf/forms/re776.pdf' },
      { label: 'Public License Lookup', url: 'https://www2.dre.ca.gov/PublicASP/pplinfo.asp' },
    ],
    notes: 'Free Excel bulk file: Lic_Number, Lic_Type (Salesperson/Broker/Officer/Corporation), Lic_Status, expiration, Related_Lic_Number (responsible broker). Candidate for a nightly-import provider. Use restrictions: to be verified.' },
  { state: 'IL', metros: ['Chicago'], regulator: 'Illinois Dept. of Financial and Professional Regulation (IDFPR)', kinds: ['socrata_api', 'web_form'], automatedInBuild: false,
    sources: [
      { label: 'Professional Licensing (pzzh-kp68) on data.illinois.gov', url: 'https://data.illinois.gov/Business-and-Workforce/Professional-Licensing/pzzh-kp68' },
      { label: 'IDFPR License Lookup', url: 'https://idfpr.illinois.gov/checklicense.html' },
    ],
    notes: 'Socrata; fields (read live): license_type, description (BROKER / MANAGING BROKER), license_number, license_status, expiration_date, first/last name, business_name, ever_disciplined, discipline fields. Includes non-active statuses. Next provider to automate.' },
  { state: 'FL', metros: ['Miami'], regulator: 'Florida DBPR, Division of Real Estate', kinds: ['bulk_file', 'web_form'], automatedInBuild: false,
    sources: [
      { label: 'Real Estate Commission public-records downloads (weekly CSV)', url: 'https://www2.myfloridalicense.com/real-estate-commission/public-records/' },
      { label: 'DBPR Verify a Licensee', url: 'https://www.myfloridalicense.com/portalsearches/VerifyLicensee' },
    ],
    notes: 'Weekly CSV (active and inactive): license number, rank (SL sales associate, BK broker…), primary/secondary status, expiration, employer name and license number. Weekly lag — fine for re-checks, not instant signup.' },
  { state: 'MA', metros: ['Boston'], regulator: 'Massachusetts Division of Occupational Licensure (Board of Real Estate Brokers and Salespersons)', kinds: ['rest_api', 'web_form'], automatedInBuild: false,
    sources: [
      { label: 'MA Professional Licensing API reference', url: 'https://licensing.api.secure.digital.mass.gov/api/' },
      { label: 'MA Professional Licensing API: agencies, boards and types', url: 'https://www.mass.gov/info-details/ma-professional-licensing-api-agencies-boards-and-types' },
      { label: 'DOL Check a license', url: 'https://www.mass.gov/info-details/division-of-occupational-licensure-check-a-license' },
    ],
    notes: 'State REST API covering DOL boards incl. real estate (API page returned HTTP 200). Auth, rate limits and field names: to be verified.' },
  { state: 'WA', metros: ['Seattle'], regulator: 'Washington Department of Licensing', kinds: ['web_form'], automatedInBuild: false,
    sources: [
      { label: 'DOL open data (license COUNTS only, a2n7-rij5)', url: 'https://data.wa.gov/Employment/Department-of-Licensing-Professional-License-Count/a2n7-rij5' },
      { label: 'DOL open data index', url: 'https://dol.wa.gov/about/reports-and-data/open-data' },
    ],
    notes: 'Open data found has only counts by type/county, not individual licensees. Individual lookup is the DOL web license search (exact URL and any bulk option: to be verified). Manual review.' },
  { state: 'TX', metros: ['Austin', 'Houston'], regulator: 'Texas Real Estate Commission (TREC)', kinds: ['socrata_api', 'bulk_file', 'web_form'], automatedInBuild: false,
    sources: [
      { label: 'Broker and Sales Agent License Holder Information (s7ft-44qi) on data.texas.gov', url: 'https://data.texas.gov/dataset/Broker-and-Sales-Agent-License-Holder-Information/s7ft-44qi' },
      { label: 'TREC High Value Data Sets (daily)', url: 'https://www.trec.texas.gov/public/high-value-data-sets' },
      { label: 'TREC file format', url: 'https://www.trec.texas.gov/public/trec-public-information-files-instructions' },
    ],
    notes: 'Daily; active plus expired/suspended/revoked within 5 years. Fields: license_type (SALE, BRK, BLLC, BCRP…), license_number, full_name, status, license_expiration_date, related license (sponsor for agents, designated officer for firms). Strong candidate.' },
  { state: 'CO', metros: ['Denver'], regulator: 'Colorado DORA, Division of Real Estate', kinds: ['socrata_api', 'web_form'], automatedInBuild: false,
    sources: [{ label: 'Licensed Real Estate Professionals in Colorado (4zse-6bnw)', url: 'https://data.colorado.gov/Regulations/Licensed-Real-Estate-Professionals-in-Colorado/4zse-6bnw' }],
    notes: 'Socrata; fields (read live): lastname, firstname, entityname, licenseprefix, licensenumber, licensetype, licenseexpirationdate, licensestatus, casenumber, programaction (discipline), verifylicense. No salesperson class (associate broker = FA prefix). Strong candidate.' },
  { state: 'GA', metros: ['Atlanta'], regulator: 'Georgia Real Estate Commission (GREC)', kinds: ['web_form'], automatedInBuild: false,
    sources: [
      { label: 'GREC license search', url: 'https://ata.grec.state.ga.us/Account/Search' },
      { label: 'GREC database order form (bulk file, paid)', url: 'https://grec.state.ga.us/wp-content/uploads/pdfs/RealEstate/GRECDatabaseOrderForm.pdf' },
    ],
    notes: 'Free web search only. Monthly bulk licensee file is sold (reported $200, paid by check — to be verified; not purchased). Manual review.' },
];

export function stateLookup(state: string): StateLookup | undefined {
  return STATE_LOOKUPS.find((s) => s.state === state.toUpperCase());
}

/**
 * ARELLO — optional PAID multi-state provider. NOT signed up, nothing purchased
 * (Errol: "don't sign up for it or spend any money"). Everything below is TO BE VERIFIED:
 *  - Since Oct 27 2025 the ARELLO API (formerly LVWS) is sold only via the SourceRE Data Marketplace.
 *  - "Search" plan: POST https://api.sourceredb.com/Search with jurisdiction, licenseNumber,
 *    lastName, firstName; JWT bearer token; scored matches; test mode via searchMode.
 *  - Priced per jurisdiction, monthly (Search) or yearly (Replication); arello.org shows
 *    "Search … starting at $300" (period/inclusions not stated).
 *  - Coverage "2.9M+ license records … from participating jurisdictions"; which of our 9 states
 *    participate and the data-use terms: to be verified.
 * Sources: https://arello.org/components/ · https://docs.sourceredb.com/ ·
 *          https://sourcere.com/news/arello-partners-with-sourcere-for-data-licensing-and-distribution/
 */
export const ARELLO_EVALUATION = {
  status: 'not_signed_up' as const,
  enabled: false,
  endpoint: 'https://api.sourceredb.com/Search',
  costToBeVerified: 'Search plan "starting at $300" per arello.org; per jurisdiction; billing period to be verified',
  processToBeVerified: 'Buy an ARELLO feed in the SourceRE Data Marketplace → JWT token → build against test mode → go live',
};
