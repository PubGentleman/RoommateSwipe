import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const noComments = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

describe('match accept path', () => {
  const discover = noComments(read('services/discoverService.ts'));
  const start = discover.indexOf('export async function acceptInterestCard');
  const body = discover.slice(start, discover.indexOf('\nexport ', start + 10));

  it('does not insert into matches from the client when accepting', () => {
    expect(body).not.toMatch(/from\('matches'\)\s*\.upsert|from\('matches'\)\s*\.insert/);
  });
  it('records the reverse like so the database trigger creates the match', () => {
    // Fix list Dec 7 2026: through record_swipe (draft 80), which also replaces an earlier pass (the old upsert hit the update guard).
    expect(body).toMatch(/recordSwipeAction\(userId, senderId, 'like'(?:,[^)]*)?\)/);
  });
  it('reads the match back in either user order', () => {
    expect(body).toMatch(/\.or\(`and\(user_id_1\.eq/);
  });
  it('still sends the accepted push', () => {
    expect(body).toMatch(/interest_accepted/);
  });
});

describe('cold message threads', () => {
  const msg = noComments(read('services/messageService.ts'));
  it('reuses an existing pair either order and creates cold threads with sender as user_id_1', () => {
    expect(msg).toMatch(/or\(`and\(user_id_1\.eq\.\$\{userId\},user_id_2\.eq\.\$\{recipientId\}\)/);
    expect(msg).toMatch(/match_type: 'cold'/);
  });
});

describe('matches migration draft 06', () => {
  const sql = read('supabase/drafts/fixes/06_matches_accept_path.sql');
  it('only lets clients create cold/support rows', () => {
    expect(sql).toMatch(/match_type in \('cold', ?'support'\)/i);
  });
  it('has a rollback', () => {
    expect(read('supabase/drafts/fixes/06_matches_accept_path.rollback.sql').length).toBeGreaterThan(100);
  });
});

describe('Anthropic model ids', () => {
  it('no Edge Function hard-codes a model id', () => {
    const { execSync } = require('child_process');
    const out = execSync(
      "grep -rn \"claude-\\(sonnet\\|haiku\\|opus\\)\" supabase/functions --include=*.ts | grep -v '_shared/ai.ts' | grep -v '^[^:]*:[0-9]*:\\s*//' | grep -v '\\* ' || true",
      { cwd: root }
    ).toString();
    expect(out.trim()).toBe('');
  });
  it('_shared/ai.ts defaults to xAI grok-4.3 and keeps non-retired Anthropic rollback ids env-overridable', () => {
    const m = read('supabase/functions/_shared/ai.ts');
    expect(m).toMatch(/smart: 'grok-4\.3', fast: 'grok-4\.3'/);
    expect(m).toMatch(/AI_SONNET_MODEL/);
    expect(m).toMatch(/'claude-sonnet-5-5'/);
    expect(m).not.toMatch(/\|\| 'claude-sonnet-4-5'/);
  });
});
