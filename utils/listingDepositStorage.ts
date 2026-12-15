/**
 * Save/load the listing security deposit (price picker rework, Dec 14 2026).
 *
 * Draft 186 adds listings.deposit_mode + listings.security_deposit. Until it is applied the deposit is kept
 * as marker lines in the description ("Security Deposit: $1,500", "Deposit: Required", "Deposit: None").
 * The code works both ways: it checks whether the columns exist (cached probe) and falls back to the
 * description lines if a write fails because the columns are missing (42703 / PGRST204).
 */
import { supabase } from '@/lib/supabase';
import {
  DepositValue, splitListingDescription, depositDescriptionLines, resolveListingDeposit,
} from '@/utils/money';

let columnsExist: boolean | null = null;
let probe: Promise<boolean> | null = null;

export function isMissingColumnError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = `${err.message || ''} ${err.details || ''}`;
  if (code === '42703' || code === 'PGRST204') return /deposit_mode|security_deposit|column/i.test(msg) || code === 'PGRST204';
  return /column .*(deposit_mode|security_deposit).* does not exist/i.test(msg)
    || /could not find the '(deposit_mode|security_deposit)' column/i.test(msg);
}

/** True once draft 186 is applied. Cached for the session; errors other than a missing column are treated as "not yet". */
export async function depositColumnsExist(): Promise<boolean> {
  if (columnsExist != null) return columnsExist;
  if (!probe) {
    probe = (async () => {
      try {
        const { error } = await supabase.from('listings').select('deposit_mode,security_deposit').limit(1);
        if (!error) { columnsExist = true; return true; }
        if (isMissingColumnError(error)) { columnsExist = false; return false; }
        return false; // unknown (network, signed out): use the description fallback, don't cache
      } catch {
        return false;
      } finally {
        probe = null;
      }
    })();
  }
  return probe;
}

/** Test helper. */
export function __setDepositColumnsExistForTests(v: boolean | null) { columnsExist = v; probe = null; }

export function buildListingDescription(body: string, houseRules: string, dep: DepositValue, withDepositLines: boolean): string {
  let out = (body || '').trim();
  if (withDepositLines) {
    for (const line of depositDescriptionLines(dep)) out += `\n\n${line}`;
  }
  if ((houseRules || '').trim()) out += `\n\nHouse Rules: ${houseRules.trim()}`;
  return out;
}

/**
 * Prepare the description + deposit columns for a listing save.
 * Returns the payload fields and a `legacy` description to retry with if the columns turn out to be missing.
 */
export async function depositFieldsForSave(body: string, houseRules: string, dep: DepositValue): Promise<{
  fields: Record<string, any>; legacyDescription: string; usedColumns: boolean;
}> {
  const hasCols = await depositColumnsExist();
  const legacyDescription = buildListingDescription(body, houseRules, dep, true);
  if (!hasCols) return { fields: { description: legacyDescription }, legacyDescription, usedColumns: false };
  const mode = dep.mode;
  return {
    fields: {
      description: buildListingDescription(body, houseRules, dep, false),
      deposit_mode: mode,
      security_deposit: mode === 'amount' && dep.amount && dep.amount > 0 ? Math.round(dep.amount) : null,
    },
    legacyDescription,
    usedColumns: true,
  };
}

/** Load a listing's description parts and deposit (columns first, description lines as fallback). */
export function readListingDeposit(listing: any): { description: string; houseRules: string; deposit: DepositValue } {
  const parts = splitListingDescription(listing?.description);
  return { description: parts.description, houseRules: parts.houseRules, deposit: resolveListingDeposit(listing) };
}
