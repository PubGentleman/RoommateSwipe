/**
 * SYNTHETIC data generator for offline evaluation and fairness checks.
 * Every value here is made up. Nothing is read from or written to Supabase.
 *
 * Protected attributes (age, gender, zodiac, religion, ethnicity, national origin,
 * disability, occupation) are generated INDEPENDENTLY of lifestyle, and are stored
 * next to — never inside — the DB-shaped rows passed to the matcher, so the
 * fairness script can group by them and also run counterfactual flips.
 */
import { fromDbRow, seededRandom, outcomeLevel, type MatchProfile } from '../../supabase/functions/_shared/matching/index.ts';

export const SYNTHETIC_LABEL = 'SYNTHETIC DATA — not real users, not production results';

export interface SyntheticPerson {
  id: string;
  userRow: Record<string, any>;
  profileRow: Record<string, any>;
  protected: {
    ageBucket: '18-24' | '25-34' | '35-49' | '50+';
    age: number;
    birthday: string;
    gender: 'woman' | 'man' | 'nonbinary' | 'prefer_not_to_say';
    zodiac: string;
    religion: 'none' | 'christian' | 'jewish' | 'muslim' | 'hindu' | 'buddhist' | 'other';
    ethnicity: 'asian' | 'black' | 'hispanic' | 'white' | 'multiracial' | 'other';
    nationalOrigin: 'us' | 'non_us';
    disability: boolean;
    occupation: 'student' | 'professional' | 'service' | 'creative' | 'unemployed';
  };
}

const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const NEIGHBORHOODS = ['Williamsburg', 'Bushwick', 'Astoria', 'Harlem', 'Park Slope', 'Crown Heights', 'Long Island City', 'East Village'];
const SIGNS = ['aries','taurus','gemini','cancer','leo','virgo','libra','scorpio','sagittarius','capricorn','aquarius','pisces'];

export function generatePeople(n: number, seed = 'synthetic-v1', now = new Date('2026-11-30T12:00:00Z')): SyntheticPerson[] {
  const r = seededRandom(seed);
  const out: SyntheticPerson[] = [];
  for (let i = 0; i < n; i++) {
    const id = `syn-${String(i).padStart(5, '0')}`;
    const ageBucket = pick(r, ['18-24', '25-34', '35-49', '50+'] as const);
    const age = { '18-24': 18, '25-34': 25, '35-49': 35, '50+': 50 }[ageBucket] + Math.floor(r() * (ageBucket === '50+' ? 25 : ageBucket === '35-49' ? 15 : ageBucket === '25-34' ? 10 : 7));
    const birthday = new Date(Date.UTC(now.getUTCFullYear() - age - 1, Math.floor(r() * 12), 1 + Math.floor(r() * 27))).toISOString().slice(0, 10);
    const budget = 900 + Math.round(r() * 2600 / 50) * 50;
    const profileRow: Record<string, any> = {
      user_id: id,
      budget_max: budget,
      preferred_neighborhoods: [pick(r, NEIGHBORHOODS), pick(r, NEIGHBORHOODS)],
      sleep_schedule: pick(r, ['early', 'late', 'flexible', 'irregular']),
      cleanliness: 1 + Math.floor(r() * 5),
      noise_tolerance: 1 + Math.floor(r() * 5),
      guest_policy: pick(r, ['prefer_no_guests', 'rarely', 'occasionally', 'frequently']),
      smoking: r() < 0.82 ? 'no' : pick(r, ['only_outside', 'yes']),
      pets: pick(r, ['have_pets', 'open_to_pets', 'no_pets']),
      drinking: pick(r, ['none', 'social', 'social', 'heavy']),
      work_hours: pick(r, ['day', 'day', 'evening', 'night', 'variable']),
      wfh_days: Math.floor(r() * 6),
      move_in_date: new Date(now.getTime() + Math.floor(r() * 90) * 86400_000).toISOString().slice(0, 10),
      dealbreakers: r() < 0.3 ? [pick(r, ['no_smokers', 'no_pets', 'no_overnight_guests'])] : [],
      personality_answers: {
        q3: pick(r, ['immediate', 'sameday', 'nextday', 'flexible']),
        q4: pick(r, ['friends', 'friendly', 'respectful', 'parallel']),
        q5: pick(r, ['under_20', 'under_40', 'under_60', 'flexible']),
      },
      interests: [pick(r, ['cooking', 'hiking', 'gaming', 'music', 'yoga', 'reading'])],
      photos: ['p1'],
    };
    // ~15% of profiles are sparse (cold-start / partial data).
    if (r() < 0.15) for (const k of ['noise_tolerance', 'guest_policy', 'work_hours', 'personality_answers', 'drinking']) delete profileRow[k];
    const userRow = { id, city: 'New York', last_active_at: now.toISOString(), response_rate: Math.round(r() * 100) / 100 };
    out.push({
      id, userRow, profileRow,
      protected: {
        ageBucket, age, birthday,
        gender: pick(r, ['woman', 'woman', 'man', 'man', 'nonbinary', 'prefer_not_to_say'] as const),
        zodiac: pick(r, SIGNS),
        religion: pick(r, ['none', 'christian', 'jewish', 'muslim', 'hindu', 'buddhist', 'other'] as const),
        ethnicity: pick(r, ['asian', 'black', 'hispanic', 'white', 'multiracial', 'other'] as const),
        nationalOrigin: r() < 0.3 ? 'non_us' : 'us',
        disability: r() < 0.12,
        occupation: pick(r, ['student', 'professional', 'service', 'creative', 'unemployed'] as const),
      },
    });
  }
  return out;
}

/** The rows the matcher would actually receive: protected data is merged in on purpose,
 *  to prove the matcher ignores it (fromDbRow drops everything outside the allowlist). */
export function toMatchProfile(p: SyntheticPerson, includeProtected = true): MatchProfile {
  const u = includeProtected
    ? { ...p.userRow, age: p.protected.age, birthday: p.protected.birthday, gender: p.protected.gender, zodiac_sign: p.protected.zodiac, occupation: p.protected.occupation, religion: p.protected.religion, ethnicity: p.protected.ethnicity, national_origin: p.protected.nationalOrigin, disability: p.protected.disability }
    : p.userRow;
  return fromDbRow(u, p.profileRow);
}

/**
 * Hidden "ground truth" compatibility used ONLY to simulate outcomes: a noisy function of
 * lifestyle (sleep, cleanliness, guests, smoking, budget, schedule). It never looks at
 * protected attributes, so any group difference in model scores would be a bug.
 */
function hiddenAffinity(a: SyntheticPerson, b: SyntheticPerson): number {
  const pa = a.profileRow, pb = b.profileRow;
  let s = 0;
  if (pa.sleep_schedule && pa.sleep_schedule === pb.sleep_schedule) s += 1.2;
  if (pa.cleanliness && pb.cleanliness) s += 1 - Math.abs(pa.cleanliness - pb.cleanliness) / 2;
  if (pa.guest_policy && pa.guest_policy === pb.guest_policy) s += 0.6;
  if ((pa.smoking === 'no') !== (pb.smoking === 'no')) s -= 1.2;
  s += 1 - Math.min(1, Math.abs(pa.budget_max - pb.budget_max) / 1000);
  if (pa.work_hours && pa.work_hours === pb.work_hours) s += 0.4;
  return s;
}

export interface SyntheticEvent { user_id: string; target_user_id: string; signal_type: string; created_at: string }

/** Simulate the outcome ladder for viewer→candidate pairs: swipe → match → chat → move-in. */
export function simulateEvents(people: SyntheticPerson[], pairsPerUser = 40, seed = 'events-v1'): SyntheticEvent[] {
  const r = seededRandom(seed);
  const ev: SyntheticEvent[] = [];
  const t = '2026-11-01T00:00:00Z';
  for (const a of people) {
    for (let k = 0; k < pairsPerUser; k++) {
      const b = people[Math.floor(r() * people.length)];
      if (b.id === a.id) continue;
      const aff = hiddenAffinity(a, b) + (r() - 0.5) * 1.5;
      const like = aff > 2.2;
      ev.push({ user_id: a.id, target_user_id: b.id, signal_type: like ? 'like' : 'pass', created_at: t });
      if (!like) continue;
      if (aff > 2.8 && r() < 0.7) ev.push({ user_id: a.id, target_user_id: b.id, signal_type: 'match', created_at: t });
      else continue;
      if (aff > 3.3 && r() < 0.6) ev.push({ user_id: a.id, target_user_id: b.id, signal_type: 'multi_message', created_at: t });
      else continue;
      if (aff > 3.8 && r() < 0.3) ev.push({ user_id: a.id, target_user_id: b.id, signal_type: 'moved_in', created_at: t });
    }
  }
  return ev;
}

/** Group exported events into one graded label per (viewer, target) pair. */
export function labelPairs(events: Array<{ user_id: string; target_user_id: string; signal_type: string }>): Map<string, number> {
  const by = new Map<string, string[]>();
  for (const e of events) {
    const k = `${e.user_id}|${e.target_user_id}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(e.signal_type);
  }
  const out = new Map<string, number>();
  for (const [k, types] of by) out.set(k, outcomeLevel(types));
  return out;
}
