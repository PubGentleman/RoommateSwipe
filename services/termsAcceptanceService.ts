import { supabase } from '../lib/supabase';
import { isPiProfileCollectionActive } from '../constants/piProfileStrings';

export async function isNewTermsConsentAvailable(): Promise<boolean> {
  if (!isPiProfileCollectionActive()) return false;
  try {
    // Read-only probe: this RPC ships with the three-parameter Terms acceptance RPC.
    const { data, error } = await (supabase as any).rpc('get_my_pi_profile_settings');
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return false;
    const answer = data.pi_ai_summary_allowed;
    if (!(answer === null || typeof answer === 'boolean')) return false;
    return data.collection_active === true && isPiProfileCollectionActive();
  } catch {
    return false;
  }
}

export function isMissingFunctionError(error: any): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883';
}

export interface TermsAcceptanceResult {
  data: any;
  piChatLearning: boolean;
  recordedAiSummary: boolean;
  aiSummaryAllowed: boolean | null;
}

export async function recordTermsAcceptance(
  version: string,
  piChatLearning: boolean,
  piAiSummaryAllowed?: boolean | null,
): Promise<TermsAcceptanceResult> {
  const explicitAi = typeof piAiSummaryAllowed === 'boolean' ? piAiSummaryAllowed : null;
  const legacyChoice = explicitAi !== null ? false : piChatLearning === true;

  const call = async (args: Record<string, any>) => {
    try {
      return await (supabase as any).rpc('record_terms_acceptance', args);
    } catch (e: any) {
      return { data: null, error: e ?? new Error('Could not save your answer.'), thrown: e };
    }
  };
  const legacy = async (choice: boolean): Promise<TermsAcceptanceResult> => {
    const result = await call({ p_version: version, p_pi_chat_learning: choice });
    if (result.error) {
      if (result.thrown) throw result.thrown;
      throw new Error(result.error.message || 'Could not save your answer.');
    }
    return { data: result.data, piChatLearning: choice, recordedAiSummary: false, aiSummaryAllowed: null };
  };

  if (explicitAi === null || !isPiProfileCollectionActive()) {
    // Before launch, only the optional legacy checkbox can opt in to Pi chat learning.
    return legacy(legacyChoice);
  }
  if (!(await isNewTermsConsentAvailable())) {
    return legacy(false);
  }

  const result = await call({
    p_version: version,
    p_pi_chat_learning: explicitAi,
    p_pi_ai_summary_allowed: explicitAi,
  });
  if (result.error) {
    if (isMissingFunctionError(result.error)) {
      // The old signature cannot record AI-summary consent. Do not turn this fallback into an opt-in.
      return legacy(false);
    }
    if (result.thrown) throw result.thrown;
    throw new Error(result.error.message || 'Could not save your answer.');
  }
  return { data: result.data, piChatLearning: explicitAi, recordedAiSummary: true, aiSummaryAllowed: explicitAi };
}
