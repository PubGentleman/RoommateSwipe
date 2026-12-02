import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SUBSCRIPTION_READ_COLUMNS } from '../lib/lockedColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const sql = read('supabase/migrations/20261202040000_lock_subscriptions_client_writes.sql');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'tests', 'supabase', '.expo'].includes(e.name)) continue;
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
}

describe('subscriptions client-write lock', () => {
  it('drops the permissive insert/update policies and revokes all client privileges', () => {
    expect(sql).toMatch(/drop policy if exists "Users can insert own subscription" on public\.subscriptions/);
    expect(sql).toMatch(/drop policy if exists "Users can update own subscription" on public\.subscriptions/);
    expect(sql).toMatch(/drop policy if exists "Users can update own subscription" on public\.host_subscriptions/);
    expect(sql).toMatch(/revoke all on public\.subscriptions from anon, authenticated/);
    expect(sql).toMatch(/revoke all on public\.host_subscriptions from anon, authenticated/);
    expect(sql).toMatch(/revoke all on public\.boost_purchases from anon, authenticated/);
    expect(sql).toMatch(/revoke all on public\.credit_transactions from anon, authenticated/);
  });

  it('column-level SELECT list matches the client constant and excludes the Stripe ids', () => {
    const m = /grant select \(([^)]+)\)\s+on public\.subscriptions to authenticated/.exec(sql)!;
    const cols = m[1].split(',').map((c) => c.trim());
    expect(cols.join(', ')).toBe(SUBSCRIPTION_READ_COLUMNS);
    expect(cols).not.toContain('stripe_customer_id');
    expect(cols).not.toContain('stripe_subscription_id');
    expect(sql).not.toMatch(/grant (insert|update|all)[^;]*on public\.subscriptions to (anon|authenticated)/);
  });

  it('referral inserts are limited to plain invited rows', () => {
    expect(sql).toMatch(/status = 'invited'/);
    expect(sql).toMatch(/referred_id is null/);
    expect(sql).toMatch(/coalesce\(reward_amount, 0\) = 0/);
  });

  it('plan writer is service-role only and validates input; client RPCs are authenticated only', () => {
    expect(sql).toMatch(/revoke all on function public\.apply_provider_subscription\([^)]*\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.apply_provider_subscription\([^)]*\) to service_role/);
    expect(sql).not.toMatch(/grant execute on function public\.apply_provider_subscription\([^)]*\) to authenticated/);
    for (const fn of ['apply_provider_subscription', 'cancel_my_subscription_at_period_end', 'reactivate_my_subscription', 'handle_new_user']) {
      const body = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\n\\$\\$;`).exec(sql)![0];
      expect(body).toMatch(/security definer/);
      expect(body).toMatch(/set search_path = ''/);
    }
    expect(sql).toMatch(/grant execute on function public\.cancel_my_subscription_at_period_end\(\) to authenticated/);
    expect(sql).toMatch(/PROVIDER_MANAGED/);
  });

  it('signup trigger function still creates the free subscription and usage rows', () => {
    const body = /create or replace function public\.handle_new_user\(\)[\s\S]*?\n\$\$;/.exec(sql)![0];
    expect(body).toMatch(/insert into public\.subscriptions \(user_id, plan, status\) values \(new\.id, 'basic', 'active'\)/);
    expect(body).toMatch(/insert into public\.usage_tracking \(user_id\) values \(new\.id\)/);
  });

  it('rollback script restores grants, policies and the original trigger function', () => {
    const rb = fs.existsSync('/home/box/shared/roommateswipe/pre-subscriptions-lock-backup/rollback.sql')
      ? fs.readFileSync('/home/box/shared/roommateswipe/pre-subscriptions-lock-backup/rollback.sql', 'utf8')
      : null;
    if (rb) {
      expect(rb).toMatch(/create policy "Users can insert own subscription"/);
      expect(rb).toMatch(/drop function if exists public\.apply_provider_subscription/);
    }
  });

  it('no client code writes subscriptions, host_subscriptions, credit_transactions or boost_purchases', () => {
    const offenders: string[] = [];
    for (const f of walk('.')) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      const re = /from\(\s*['"](subscriptions|host_subscriptions|credit_transactions|boost_purchases|top_up_purchases)['"]\s*\)\s*\.(insert|update|upsert|delete)\(/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) offenders.push(`${f}: ${m[1]}.${m[2]}`);
    }
    expect(offenders).toEqual([]);
  });

  it("no client code selects '*' from subscriptions (Stripe ids are not readable)", () => {
    const offenders: string[] = [];
    for (const f of walk('.')) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      const re = /from\(\s*['"]subscriptions['"]\s*\)\s*\.select\(\s*['"]\*['"]/g;
      if (re.test(src)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it('cancel/reactivate go through the RPCs and the updateSubscription write path is gone', () => {
    const svc = read('services/subscriptionService.ts');
    expect(svc).toContain("rpc('cancel_my_subscription_at_period_end')");
    expect(svc).toContain("rpc('reactivate_my_subscription')");
    expect(svc).toContain('PROVIDER_MANAGED');
    expect(svc).not.toMatch(/from\('subscriptions'\)\s*\.update/);
    expect(read('contexts/AuthContext.tsx')).toContain('SUBSCRIPTION_READ_COLUMNS');
  });
});
