/**
 * CTO-63 Phase B: Leave inquiry / Leave conversation, gated on the server actions existing.
 * Legal hard stop: the Leave items render only once the matching server function exists.
 */
import { supabase } from '../lib/supabase';

export type LeaveCapabilities = { leaveInquiry: boolean; leaveConversation: boolean };

const NONE: LeaveCapabilities = { leaveInquiry: false, leaveConversation: false };
let cached: { at: number; value: LeaveCapabilities } | null = null;

function missingFunction(error: any): boolean {
  const code = String(error?.code ?? '');
  const msg = String(error?.message ?? '');
  return code === 'PGRST202' || code === '42883' || /could not find the function|does not exist/i.test(msg);
}

/** Reads chat_leave_capabilities(). Missing function (migration not applied) means no Leave items. */
export async function getLeaveCapabilities(force = false): Promise<LeaveCapabilities> {
  if (!force && cached && Date.now() - cached.at < 60000) return cached.value;
  try {
    const { data, error } = await (supabase as any).rpc('chat_leave_capabilities');
    if (error || !data) {
      cached = { at: Date.now(), value: NONE };
      return NONE;
    }
    const value = { leaveInquiry: data.leave_inquiry === true, leaveConversation: data.leave_conversation === true };
    cached = { at: Date.now(), value };
    return value;
  } catch {
    return NONE;
  }
}

export async function leaveConversation(matchId: string): Promise<'left'> {
  const { error } = await (supabase as any).rpc('leave_conversation', { p_match_id: matchId });
  if (error) throw new Error(error.message);
  return 'left';
}

/** Match ids the caller left that have no newer message from the other person. Empty if unavailable. */
export async function myHiddenConversationIds(): Promise<Set<string>> {
  try {
    const { data, error } = await (supabase as any).rpc('my_hidden_conversations');
    if (error || !Array.isArray(data)) return new Set();
    return new Set(data.map((r: any) => String(r.match_id)));
  } catch {
    return new Set();
  }
}

export { missingFunction };
