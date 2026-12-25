/** smart-v2 Phase A #1 (Dec 25 2026): server job for users.response_rate + NULL cold-start handling. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fromDbRow, rankDeck } from '../supabase/functions/_shared/matching/index.ts';

vi.mock('../utils/storage', () => ({
  StorageService: {
    getConversations: vi.fn(async () => []),
    getUsers: vi.fn(async () => []),
    setUsers: vi.fn(async () => {}),
    setConversations: vi.fn(async () => {}),
    addNotification: vi.fn(async () => {}),
  },
}));

import { StorageService } from '../utils/storage';
import { calculateResponseRate, formatResponseRatePercent } from '../services/responseTrackingService';

const DIR = path.resolve(__dirname, '../supabase/drafts/smart-v2-response-rate-1225');
const FWD = path.join(DIR, '202_response_rate_server_job.sql');
const RB = path.join(DIR, '202_response_rate_server_job.rollback.sql');

const prof = (id: string, over: Record<string, any> = {}) => fromDbRow({ id, city: 'New York' }, {
  user_id: id, sleep_schedule: 'early', cleanliness: 'very_tidy', noise_tolerance: 2, guest_policy: 'rarely', smoking: 'no', pets: 'no_pets',
  budget_max: 2000, preferred_neighborhoods: ['Astoria'], move_in_date: '2027-01-15', work_hours: 'day', wfh_days: 2,
  personality_answers: { q1: 'quiet_night_in', q2: 'direct', q3: 'clean_as_you_go', q4: 'friendly', q5: 'flexible' },
  photos: ['p'], bio: 'hi', ...over,
});

function rankOf(responseRate: unknown, signalCount = 0): number {
  const viewer = prof('v');
  const cand: any = { ...prof('c'), responseRate };
  const out = rankDeck({ viewer, candidates: [{ item: 'c', profile: cand }], signalCount, seed: 's', epsilon: 0, minScore: 0 });
  expect(out).toHaveLength(1);
  return out[0].rank;
}

describe('deck.ts responsiveness blend', () => {
  it('treats null / undefined response rate as the neutral 0.5 prior, not 1.0', () => {
    const neutral = rankOf(0.5);
    expect(rankOf(null)).toBe(neutral);
    expect(rankOf(undefined)).toBe(neutral);
    expect(rankOf(null)).not.toBe(rankOf(1));
    expect(rankOf(undefined)).not.toBe(rankOf(1));
  });

  it('treats NaN as neutral instead of producing a NaN rank', () => {
    expect(rankOf(NaN)).toBe(rankOf(0.5));
    expect(Number.isFinite(rankOf(NaN))).toBe(true);
  });

  it('ranks high responders above low responders (cold and learned stages)', () => {
    for (const signals of [0, 50]) {
      expect(rankOf(1, signals)).toBeGreaterThan(rankOf(0.5, signals));
      expect(rankOf(0.5, signals)).toBeGreaterThan(rankOf(0, signals));
    }
  });

  it('fromDbRow maps a NULL users.response_rate to undefined and parses numeric strings', () => {
    expect(fromDbRow({ id: 'a', response_rate: null }, {}).responseRate).toBeUndefined();
    expect(fromDbRow({ id: 'a' }, {}).responseRate).toBeUndefined();
    expect(fromDbRow({ id: 'a', response_rate: 80 }, {}).responseRate).toBeCloseTo(0.8);
    expect(fromDbRow({ id: 'a', response_rate: '80.00' as any }, {}).responseRate).toBeCloseTo(0.8);
    expect(fromDbRow({ id: 'a', response_rate: 0 }, {}).responseRate).toBe(0);
  });
});

describe('responseTrackingService NULL handling', () => {
  it('formats stored rates and never renders null% / NaN%', () => {
    expect(formatResponseRatePercent(null)).toBeNull();
    expect(formatResponseRatePercent(undefined)).toBeNull();
    expect(formatResponseRatePercent('')).toBeNull();
    expect(formatResponseRatePercent(NaN)).toBeNull();
    expect(formatResponseRatePercent('abc')).toBeNull();
    expect(formatResponseRatePercent(-1)).toBeNull();
    expect(formatResponseRatePercent(0)).toBe('0%');
    expect(formatResponseRatePercent(87.6)).toBe('88%');
    expect(formatResponseRatePercent('72.00')).toBe('72%');
    expect(formatResponseRatePercent(100)).toBe('100%');
  });

  it('calculateResponseRate returns null (not 100) when there are no eligible conversations', async () => {
    (StorageService.getConversations as any).mockResolvedValueOnce([]);
    await expect(calculateResponseRate('agent1')).resolves.toBeNull();
  });

  it('calculateResponseRate still computes a rate when conversations exist', async () => {
    const now = Date.now();
    (StorageService.getConversations as any).mockResolvedValueOnce([
      { id: '1', isInquiryThread: true, hostId: 'agent1', timestamp: new Date(now - 3 * 864e5).toISOString(),
        last_renter_message_at: new Date(now - 3 * 864e5).toISOString(), last_agent_response_at: new Date(now - 3 * 864e5 + 36e5).toISOString() },
      { id: '2', isInquiryThread: true, hostId: 'agent1', timestamp: new Date(now - 4 * 864e5).toISOString(),
        last_renter_message_at: new Date(now - 4 * 864e5).toISOString(), last_agent_response_at: new Date(now - 1 * 864e5).toISOString() },
    ]);
    (StorageService.getUsers as any).mockResolvedValueOnce([]);
    await expect(calculateResponseRate('agent1')).resolves.toBe(50);
  });
});

describe('draft migration 202_response_rate_server_job', () => {
  const sql = existsSync(FWD) ? readFileSync(FWD, 'utf8') : '';
  const rb = existsSync(RB) ? readFileSync(RB, 'utf8') : '';
  const code = sql.replace(/--.*$/gm, '');

  it('ships forward and rollback drafts', () => {
    expect(existsSync(FWD)).toBe(true);
    expect(existsSync(RB)).toBe(true);
  });

  it('defines a SECURITY DEFINER function with a fixed search_path', () => {
    expect(code).toMatch(/create or replace function public\.compute_user_response_rates\(window_days integer default 30\)/i);
    expect(code).toMatch(/security definer/i);
    expect(code).toMatch(/set search_path = public, pg_temp/i);
  });

  it('locks execution to service_role', () => {
    expect(code).toMatch(/revoke all on function public\.compute_user_response_rates\(integer\) from public, anon, authenticated;/i);
    expect(code).toMatch(/grant execute on function public\.compute_user_response_rates\(integer\) to service_role;/i);
    expect(code).not.toMatch(/grant execute[^;]*to (anon|authenticated|public)/i);
  });

  it('applies the 24h grace window and the rolling window', () => {
    expect(code).toMatch(/v_grace\s+interval := interval '24 hours'/);
    expect(code).toMatch(/f\.started_at <= v_now - v_grace/);
    expect(code).toMatch(/f\.started_at >= v_now - make_interval\(days => v_days\)/);
  });

  it('ignores system, deleted, outsider and support-thread messages', () => {
    expect(code).toMatch(/msg\.deleted_at is null/);
    expect(code).toMatch(/message_type, 'text'\) <> 'system'/);
    expect(code).toMatch(/msg\.sender_id in \(t\.user_id_1, t\.user_id_2\)/);
    expect(code).toMatch(/is_support_thread, false\) = false/);
    expect(code).toMatch(/match_type, ''\) <> 'support'/);
  });

  it('stores NULL for users with no eligible inbound conversations and drops DEFAULT 100', () => {
    expect(code).toMatch(/left join per_user p on p\.user_id = u\.id/);
    expect(code).toMatch(/alter column response_rate drop default/i);
    expect(code).toMatch(/avg_response_time_minutes/);
    expect(code).toMatch(/median_response_time_minutes/);
  });

  it('schedules idempotently with pg_cron when installed', () => {
    expect(code).toMatch(/cron\.unschedule\('compute-user-response-rates'\)/);
    expect(code).toMatch(/cron\.schedule\('compute-user-response-rates', '23 \*\/6 \* \* \*'/);
  });

  it('has no transaction control so it can be dry-run inside BEGIN ... ROLLBACK', () => {
    expect(code).not.toMatch(/^\s*(begin|commit)\s*;/im);
  });

  it('rollback unschedules, drops the function and columns, and restores DEFAULT 100', () => {
    const r = rb.replace(/--.*$/gm, '');
    expect(r).toMatch(/cron\.unschedule\('compute-user-response-rates'\)/);
    expect(r).toMatch(/drop function if exists public\.compute_user_response_rates\(integer\)/);
    expect(r).toMatch(/drop column if exists avg_response_time_minutes/);
    expect(r).toMatch(/drop column if exists median_response_time_minutes/);
    expect(r).toMatch(/alter column response_rate set default 100/);
  });
});
