import { supabase } from '../lib/supabase';
import type { DailyQuestion } from '../types/models';
import { requestRenterPaywall } from './renterPaywallEvents';
import { RenterPlanRequiredError } from '../services/renterPaywallService';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';

export async function getDailyQuestion(): Promise<DailyQuestion | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;

    const response = await fetch(
      `${supabaseUrl}/functions/v1/generate-daily-question`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) return null;
    const { question } = await response.json();
    return question;
  } catch (error) {
    console.error('[getDailyQuestion] error:', error);
    return null;
  }
}

export async function answerDailyQuestion(questionId: string, selectedValue: string): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;

    const response = await fetch(
      `${supabaseUrl}/functions/v1/answer-daily-question`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ questionId, selectedValue }),
      }
    );

    if (!response.ok) return false;
    const { success } = await response.json();
    return success;
  } catch (error) {
    console.error('[answerDailyQuestion] error:', error);
    return false;
  }
}

export interface AIServiceMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: Date;
}

export interface AIResponse {
  reply: string;
  remainingMessages: number;
  plan: string;
}

const PROFILE_UPDATE_OPEN = '<profile_update>';
const PROFILE_UPDATE_CLOSE = '</profile_update>';

/** Removes all complete (and any trailing unclosed) <profile_update> control blocks from AI text. */
export function stripProfileUpdateTags(text: string): string {
  if (!text) return '';
  return text
    .replace(/<profile_update>[\s\S]*?<\/profile_update>/gi, '')
    .replace(/<profile_update>[\s\S]*$/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Stateful streaming filter that holds back partial/complete <profile_update> control blocks so raw XML never renders. */
export function createProfileUpdateStreamFilter() {
  let pending = '';
  let inside = false;
  const openLower = PROFILE_UPDATE_OPEN.toLowerCase();
  const closeLower = PROFILE_UPDATE_CLOSE.toLowerCase();

  function partialSuffixLen(buf: string, needle: string): number {
    const lower = buf.toLowerCase();
    const max = Math.min(buf.length, needle.length - 1);
    for (let len = max; len >= 1; len--) {
      if (lower.endsWith(needle.slice(0, len))) return len;
    }
    return 0;
  }

  return {
    push(chunk: string): string {
      pending += chunk;
      let out = '';
      while (pending.length > 0) {
        if (inside) {
          const idx = pending.toLowerCase().indexOf(closeLower);
          if (idx === -1) {
            const keep = partialSuffixLen(pending, closeLower);
            pending = keep > 0 ? pending.slice(pending.length - keep) : '';
            break;
          }
          pending = pending.slice(idx + closeLower.length);
          inside = false;
        } else {
          const idx = pending.toLowerCase().indexOf(openLower);
          if (idx === -1) {
            const keep = partialSuffixLen(pending, openLower);
            out += pending.slice(0, pending.length - keep);
            pending = keep > 0 ? pending.slice(pending.length - keep) : '';
            break;
          }
          out += pending.slice(0, idx);
          pending = pending.slice(idx + openLower.length);
          inside = true;
        }
      }
      return out;
    },
    flush(): string {
      if (inside) { pending = ''; return ''; }
      const rest = stripProfileUpdateTags(pending);
      pending = '';
      return rest;
    },
  };
}

export const createSessionId = (): string => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export async function sendAIMessage(
  message: string,
  sessionId: string,
  onChunk?: (text: string) => void,
  onComplete?: (remainingMessages: number, plan: string) => void,
  listingContext?: Record<string, any> | null,
): Promise<AIResponse> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const body: Record<string, any> = { message, sessionId };
  if (listingContext) body.listing_context = listingContext;

  const response = await fetch(
    `${supabaseUrl}/functions/v1/ai-match-assistant`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(body),
    }
  );

  if (!response.ok) {
    // Paid renter plans (switch OFF = never 402): open the paywall instead of a generic error.
    if (response.status === 402) {
      requestRenterPaywall('pi');
      throw new RenterPlanRequiredError('pi');
    }
    let serverMsg = '';
    try {
      const j = await response.clone().json();
      serverMsg = (j && (j.error || j.message)) || '';
    } catch {
      serverMsg = await response.text().catch(() => '');
    }
    const isLimit = response.status === 429;
    const fallback =
      serverMsg ||
      (isLimit
        ? "You've hit today's question limit. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99. You can also come back tomorrow."
        : "I'm having a bit of trouble connecting right now. Try sending your message again in a moment.");
    if (onChunk) {
      onChunk(fallback);
      onComplete?.(0, isLimit ? 'limit' : 'unknown');
      return { reply: fallback, remainingMessages: 0, plan: isLimit ? 'limit' : 'unknown' };
    }
    throw new Error(fallback);
  }

  const contentType = response.headers.get('content-type') || '';
  const isStreaming = contentType.includes('text/event-stream');

  if (!isStreaming || !onChunk) {
    const data = await response.json();
    if (data?.error) throw new Error(data.error);
    return { ...data, reply: stripProfileUpdateTags(String(data?.reply ?? '')) } as AIResponse;
  }

  let fullReply = '';
  let remaining = 0;
  let planResult = 'free';
  const streamFilter = createProfileUpdateStreamFilter();
  const emitChunk = (raw: string) => {
    const safe = streamFilter.push(raw);
    if (safe) {
      fullReply += safe;
      onChunk(safe);
    }
  };
  const finishFilter = () => {
    const tail = streamFilter.flush();
    if (tail) {
      fullReply += tail;
      onChunk(tail);
    }
  };

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        try {
          const data = JSON.parse(line.slice(6));
          if (data.delta) emitChunk(data.delta);
          if (data.done) {
            finishFilter();
            remaining = data.remainingMessages ?? 0;
            planResult = data.plan ?? 'free';
            onComplete?.(remaining, planResult);
          }
        } catch {}
      }
    }

    if (buffer.startsWith('data: ')) {
      try {
        const data = JSON.parse(buffer.slice(6));
        if (data.delta) emitChunk(data.delta);
        if (data.done) {
          finishFilter();
          remaining = data.remainingMessages ?? 0;
          planResult = data.plan ?? 'free';
          onComplete?.(remaining, planResult);
        }
      } catch {}
    }
  } else {
    const text = await response.text();
    const lines = text.split('\n');
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      try {
        const data = JSON.parse(line.slice(6));
        if (data.delta) emitChunk(data.delta);
        if (data.done) {
          finishFilter();
          remaining = data.remainingMessages ?? 0;
          planResult = data.plan ?? 'free';
          onComplete?.(remaining, planResult);
        }
      } catch {}
    }
  }

  finishFilter();
  return { reply: stripProfileUpdateTags(fullReply), remainingMessages: remaining, plan: planResult };
}

export async function loadConversationHistory(sessionId: string): Promise<AIServiceMessage[]> {
  const { data, error } = await supabase
    .from('ai_conversations')
    .select('id, role, content, created_at')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });

  if (error) return [];

  return (data ?? []).map(row => ({
    id: row.id,
    role: row.role as 'user' | 'assistant',
    content: row.content,
    createdAt: new Date(row.created_at),
  }));
}

export interface AskAboutProfileResponse {
  reply: string;
  targetName?: string | null;
  compatibilityScore?: number | null;
}

export async function askAIAboutProfile(
  targetProfileId: string,
  userMessage: string,
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  entryPoint = 'roommate_detail',
): Promise<AskAboutProfileResponse> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const response = await fetch(
    `${supabaseUrl}/functions/v1/ai-ask-about-profile`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        targetProfileId,
        userMessage,
        conversationHistory,
        entryPoint,
      }),
    },
  );

  if (!response.ok) {
    if (response.status === 402) {
      requestRenterPaywall('pi');
      throw new RenterPlanRequiredError('pi');
    }
    let serverMsg = '';
    try {
      const j = await response.clone().json();
      serverMsg = (j && (j.error || j.message)) || '';
    } catch {
      serverMsg = await response.text().catch(() => '');
    }
    throw new Error(serverMsg || "I'm having a bit of trouble connecting right now. Try sending your message again in a moment.");
  }

  const data = await response.json();
  if (data?.error) throw new Error(data.error);
  return {
    reply: stripProfileUpdateTags(String(data?.reply ?? '')),
    targetName: data?.targetName ?? null,
    compatibilityScore: data?.compatibilityScore ?? null,
  };
}
