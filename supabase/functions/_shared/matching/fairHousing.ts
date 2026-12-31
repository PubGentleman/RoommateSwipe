/**
 * Fair Housing guard (pending Legal review — this is an engineering control,
 * not a legal conclusion).
 *
 * Protected characteristics and close proxies must never be inputs to the
 * compatibility score, the learned weights, or Pi prompts. The scoring
 * adapters in profile.ts only copy allow-listed lifestyle fields, so these
 * keys cannot reach the score structurally; this module is the second line of
 * defence for anything serialized for an LLM.
 *
 * NOTE: `household_gender_preference` / `gender` are still used by the
 * existing user-chosen roommate gender preference filter (discoverService,
 * checkGenderCompliance, pi-auto-assemble). That behavior is intentionally
 * unchanged and is flagged for Legal; it is not part of the score.
 */

/** Keys (snake_case and camelCase) that must never be scored or sent to Pi. */
export const PROTECTED_FIELD_KEYS: readonly string[] = [
  // age
  'age', 'birthday', 'birth_date', 'birthdate', 'date_of_birth', 'dob', 'year_of_birth',
  'zodiac', 'zodiac_sign', 'zodiacSign', // derived from birthday
  'preferred_age_min', 'preferred_age_max', 'ageRange', 'age_range_opt_in', 'zodiac_show_opt_in', 'zodiac_count_opt_in',
  // sex / gender / orientation / gender identity
  'gender', 'gender_self_description', 'genderSelfDescription', 'sex', 'pronouns', 'gender_identity', 'sexual_orientation', 'orientation',
  'household_gender_preference', 'preferred_tenant_gender', 'genderPref', 'gender_preference',
  // race / color / national origin / ethnicity / language / citizenship
  'race', 'ethnicity', 'color', 'skin_color', 'national_origin', 'nationality', 'citizenship',
  'immigration_status', 'country_of_origin', 'birthplace', 'native_language', 'languages',
  // religion / creed / culture
  'religion', 'creed', 'faith', 'religious', 'cultural_background', 'culturalOpenness',
  'cultural_openness',
  // familial / marital status
  'familial_status', 'family_status', 'children', 'kids', 'has_children', 'pregnant',
  'marital_status', 'relationship_status', 'partner_status',
  // disability / health
  'disability', 'disabilities', 'medical', 'medical_conditions', 'health', 'health_conditions',
  'service_animal', 'emotional_support_animal', 'accessibility_needs', 'allergiesRestrictions',
  // source of income / lawful occupation proxies
  'source_of_income', 'income_source', 'income', 'salary', 'voucher', 'section_8',
  'housing_voucher', 'occupation', 'job_title', 'employer', 'school', 'military_status',
  'veteran_status',
];

const PROTECTED_SET = new Set(PROTECTED_FIELD_KEYS.map((k) => k.toLowerCase()));

export function isProtectedKey(key: string): boolean {
  return PROTECTED_SET.has(key.toLowerCase());
}

/**
 * Deep-copy an object, dropping protected keys at any depth.
 * Use before serializing any profile for an LLM prompt.
 */
export function stripProtectedFields<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripProtectedFields(v)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isProtectedKey(k)) continue;
      out[k] = stripProtectedFields(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Words that indicate a protected characteristic. Used to (a) drop free-form
 * interest tags from scoring and (b) reject LLM text that mentions them.
 */
const PROTECTED_TERM_PATTERNS: RegExp[] = [
  /\b(age|aged|ages|years? old|yo|older|younger|elderly|senior citizen|millennial|gen ?z|boomer)\b/i,
  /\b(\d{2})\s*(?:-|to)?\s*year[- ]?old\b/i,
  /\b(gender|male|female|man|men|woman|women|guy|girl|boy|lady|ladies|nonbinary|non-binary|trans|transgender)\b/i,
  /\b(gay|lesbian|bisexual|queer|lgbtq?\+?|straight|heterosexual|homosexual|sexual orientation)\b/i,
  /\b(race|racial|ethnic|ethnicity|black|white|asian|hispanic|latino|latina|latinx|caucasian|african|arab)\b/i,
  /\b(religio\w*|christian|muslim|islam\w*|jewish|judaism|hindu\w*|buddhis\w*|catholic|protestant|atheis\w*|church|mosque|synagogue|temple|halal|kosher)\b/i,
  /\b(cultur\w*|national origin|nationality|immigrant|citizenship|foreign|accent)\b/i,
  /\b(married|single mom|single dad|divorced|widow\w*|pregnan\w*|children|kids|family status|familial)\b/i,
  /\b(disab\w*|wheelchair|handicap\w*|blind|deaf|autis\w*|adhd|mental illness|depression|anxiety disorder|sober|recovery|rehab)\b/i,
  /\b(section ?8|voucher|welfare|ssi|ssdi|disability benefits|source of income|unemployed)\b/i,
  /\b(occupation|zodiac|horoscope|astrolog\w*|aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces)\b/i,
];

/**
 * Religion-related interest tags (Dec 7 2026, fix-everything item 9). Interest overlap is 1 of 100 points; tags that point to a
 * religion or religious practice (incl. religious diets like halal / kosher) never count toward the score. They can still be
 * shown when the person chose them. Kept separate from PROTECTED_TERM_PATTERNS so the AI-text check is not widened.
 */
const RELIGION_TAG_IDS = new Set(['halal', 'kosher', 'kosher_kitchen', 'halal_kitchen', 'religious', 'spiritual', 'faith', 'prayer']);
const RELIGION_TAG_PATTERN = /\b(religio\w*|spiritual\w*|faith\w*|pray\w*|worship\w*|church\w*|mosque|masjid|synagogue|shul|temple|gurdwara|christian\w*|catholic|protestant|evangelical|baptist|methodist|lutheran|pentecostal|mormon|lds|orthodox|muslim|islam\w*|jewish|judaism|hindu\w*|buddhis\w*|sikh\w*|jain\w*|shinto|tao\w*|pagan\w*|wicca\w*|atheis\w*|agnostic\w*|bible\w*|quran|koran|torah|talmud|gospel|scripture\w*|shabbat|sabbath|ramadan|eid|lent|passover|diwali|hanukkah|chanukah|rosh hashanah|yom kippur|halal|kosher|hijab|kippah|yarmulke|imam|rabbi|pastor|priest|ministry)\b/i;

export function isReligionRelatedTag(tag: string | null | undefined): boolean {
  if (!tag) return false;
  const t = String(tag).trim().toLowerCase();
  if (RELIGION_TAG_IDS.has(t)) return true;
  return RELIGION_TAG_PATTERN.test(t.replace(/[_-]+/g, ' '));
}

export function mentionsProtectedCharacteristic(text: string | null | undefined): boolean {
  if (!text) return false;
  return PROTECTED_TERM_PATTERNS.some((re) => re.test(text));
}

/**
 * Instruction appended to every Pi system prompt.
 */
export const FAIR_HOUSING_PROMPT_RULE =
  'Fair housing rule (mandatory): Do not consider, infer, rank on, or mention anyone\'s age, ' +
  'birthday or zodiac sign, sex or gender, gender identity, sexual orientation, race, color, ' +
  'ethnicity, national origin, citizenship, language, religion or cultural background, familial ' +
  'or marital status, pregnancy, disability or health, source of income, occupation, or military ' +
  'status — even if they appear in a bio. Base everything only on stated living habits and ' +
  'logistics: budget, location, move-in timing, sleep, cleanliness, noise, guests, smoking, pets, ' +
  'shared expenses, chores, and communication style.';
