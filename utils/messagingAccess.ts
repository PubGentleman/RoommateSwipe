import { monthlyPriceLabel } from './planPrice';
import { User } from '../types/models';
import { supabase } from '../lib/supabase';

import { fetchMyUserRow } from '../lib/publicColumns';
function extractBasePlan(plan: string | undefined | null): string {
  if (!plan) return '';
  return plan.replace(/^(agent_|company_)/, '');
}

function isPaidPlan(plan: string | undefined | null): boolean {
  const base = extractBasePlan(plan);
  return base === 'starter' || base === 'pro' || base === 'business' || base === 'enterprise';
}

export function canAccessMessages(user: User | null): boolean {
  if (!user) return false;
  const hostType = user.hostType || (user as any).host_type;

  if (hostType === 'agent') {
    const agentPlan = user.agentPlan || (user as any).agent_plan;
    if (isPaidPlan(agentPlan)) return true;
    const subPlan = user.hostSubscription?.plan;
    if (isPaidPlan(subPlan)) return true;
    return false;
  }

  if (hostType === 'company') {
    const companyPlan = (user as any).companyPlan || (user as any).company_plan;
    if (isPaidPlan(companyPlan)) return true;
    const subPlan = user.hostSubscription?.plan;
    if (isPaidPlan(subPlan)) return true;
    return false;
  }

  return true;
}

export function canAccessConversation(user: User | null, conversationId: string): boolean {
  if (!user) return false;
  if (canAccessMessages(user)) return true;

  const unlockedConvoId = user.freeMessageUnlockConversationId ||
    (user as any).free_message_unlock_conversation_id;
  return unlockedConvoId === conversationId;
}

export function hasFreeUnlockAvailable(user: User | null): boolean {
  if (!user) return false;
  if (canAccessMessages(user)) return false;
  const used = user.freeMessageUnlockUsed || (user as any).free_message_unlock_used;
  return !used;
}

export async function useFreeMessageUnlock(
  userId: string,
  conversationId: string
): Promise<{ success: boolean; error?: string }> {
  // Atomic compare-and-set on a private column: done server-side (a client UPDATE ... WHERE
  // free_message_unlock_used = false would need SELECT on that private column).
  const { error } = await supabase.rpc('claim_free_message_unlock', { p_conversation_id: conversationId });

  if (error) {
    return { success: false, error: 'Free unlock already used or update failed' };
  }

  const { data: check } = await fetchMyUserRow();

  if (!check?.free_message_unlock_used || check?.free_message_unlock_conversation_id !== conversationId) {
    return { success: false, error: 'Unlock was not applied' };
  }

  return { success: true };
}

export function getMessagingUpgradePlan(user: User | null): { plan: string; price: string } {
  if (!user) return { plan: 'Starter', price: monthlyPriceLabel('starter', 'host') };
  const hostType = user.hostType || (user as any).host_type;

  if (hostType === 'agent') {
    return { plan: 'Agent Solo', price: monthlyPriceLabel('agent_starter', 'agent') };
  }
  if (hostType === 'company') {
    return { plan: 'Company Starter', price: monthlyPriceLabel('company_starter', 'company') };
  }
  return { plan: 'Starter', price: monthlyPriceLabel('starter', 'host') };
}
