import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { hostMemberScoreLabel, type HostMemberScore } from '../services/hostGroupMemberScoreService';

const root = path.join(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const migration = read('supabase/migrations/20261229200000_host_group_member_scores.sql');
const rollback = read('supabase/migrations/rollbacks/20261229200000_host_group_member_scores.rollback.sql');
const deck = read('components/host/HostGroupsDeckD3.tsx');
const pill = read('components/host/HostScorePill.tsx');

const ms = (over: Partial<HostMemberScore> = {}): HostMemberScore => ({ userId: 'u1', score: 82, kind: 'pi', ...over });

describe('host member score labels', () => {
  it('labels Pi Match and Listing fit', () => {
    expect(hostMemberScoreLabel(ms())).toBe('82% Pi Match');
    expect(hostMemberScoreLabel(ms({ kind: 'listing_fit', score: 70 }))).toBe('70% Listing fit');
  });
  it('live-in member with no score says not enough Pi answers yet', () => {
    expect(hostMemberScoreLabel(ms({ score: null }))).toBe('Not enough Pi answers yet');
  });
  it('listing fit member with no score shows nothing', () => {
    expect(hostMemberScoreLabel(ms({ kind: 'listing_fit', score: null }))).toBeNull();
  });
  it('no row shows nothing', () => {
    expect(hostMemberScoreLabel(null)).toBeNull();
    expect(hostMemberScoreLabel(undefined)).toBeNull();
  });
});

describe('member scores migration', () => {
  it('is additive and defines the RPC with the shared host guard', () => {
    expect(migration).toContain('create or replace function public.host_group_member_scores(group_id uuid, listing_id uuid default null)');
    expect(migration).toContain('returns table(user_id uuid, score integer, kind text)');
    expect(migration).toContain('perform private.hgs_guard($2);');
    expect(migration).not.toMatch(/drop table|alter table|delete from|truncate/i);
    expect(migration).not.toMatch(/create or replace function (public\.host_group_scores|private\.hgs_)/i.source ? /create or replace function (public\.host_group_scores|private\.hgs_(?!member_listing_fit|pi_member))/i : /x/);
  });
  it('uses the fail-closed live-in check and per-member inputs without the rooms factor', () => {
    expect(migration).toContain('private.hgs_is_live_in(');
    expect(migration).toContain('private.hgs_pi_member(');
    const fit = migration.slice(migration.indexOf('function private.hgs_member_listing_fit'), migration.indexOf('function private.hgs_pi_member'));
    expect(fit).toContain('coalesce(p.budget_per_person_max, p.budget_max)');
    expect(fit).toContain('mv := p.move_in_date;');
    expect(fit).not.toMatch(/s_rooms|members <= rooms/);
  });
  it('never reads protected traits', () => {
    const code = migration.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(code).not.toMatch(/gender|birthday|zodiac|occupation|date_of_birth|ethnicity|religion/i);
  });
  it('locks down execution', () => {
    expect(migration).toContain('revoke all on function public.host_group_member_scores(uuid, uuid) from public, anon;');
    expect(migration).toContain('grant execute on function public.host_group_member_scores(uuid, uuid) to authenticated, service_role;');
  });
  it('rollback drops only the new objects', () => {
    expect(rollback).toContain('drop function if exists public.host_group_member_scores(uuid, uuid);');
    expect(rollback).not.toContain('host_group_scores(uuid);');
    expect(rollback).not.toMatch(/drop table|delete from/i);
  });
});

describe('host group detail member pills', () => {
  it('loads member scores for the opened group with the deck listing scope', () => {
    expect(deck).toContain("loadHostGroupMemberScores(viewGroupId, scopeListingId === 'all' ? null : scopeListingId)");
  });
  it('renders a pill on each member card in the detail modal', () => {
    const modal = deck.slice(deck.indexOf('testID="host-group-detail-modal"'));
    expect(modal).toContain('hostMemberScoreLabel(memberScores.get(m.id))');
    expect(modal).toContain("<HostScorePill label={memberLabel}");
  });
  it('keeps the group card badge and routes both pills through the one shared component', () => {
    expect(deck).toContain('match={currentScore ? currentScore.score : null}');
    expect(deck).toContain('groupScores.get(currentGroup.id)');
    expect(deck).toContain('testID="host-group-detail-average-pill"');
    expect(pill).toContain('export const HOST_SCORE_PILL');
    // Designer spec host-score-pill-1229: neutral white / #111 overlay chip, never coral.
    expect(pill).toContain("overlayBg: '#FFFFFF'");
    expect(pill).toContain("onWhiteBg: '#F2F3F5'");
    expect(pill).not.toContain('HOST_D3.coral');
  });
  it('does not feed scores into deck ordering', () => {
    const order = deck.slice(deck.indexOf('filterAndOrderGroupsForDeck'), deck.indexOf('filterAndOrderGroupsForDeck') + 600);
    expect(order).not.toMatch(/memberScores|groupScores/);
  });
  it('adds no Fair Housing disclaimer boxes', () => {
    const modal = deck.slice(deck.indexOf('testID="host-group-detail-modal"'));
    expect(modal).not.toMatch(/Fair Housing/i);
  });
});
