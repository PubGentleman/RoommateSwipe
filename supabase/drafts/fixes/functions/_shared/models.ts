// Single place for the Anthropic model ids used by the Edge Functions. Override per environment with Supabase secrets,
// no redeploy of code needed (secrets apply on the next function start):
//   AI_SONNET_MODEL (alias PI_SONNET_MODEL, kept for older configs)  default claude-sonnet-5-5
//   AI_HAIKU_MODEL                                                    default claude-haiku-4-5-20251001
// Why: claude-sonnet-4-5 was RETIRED on the Claude API on 2026-11-30 (requests return 404 not_found_error), and
// 'claude-sonnet-4-5-20250514' (company-pair-group) was never a valid id. Source: platform.claude.com model-deprecations page,
// checked 2026-12-02. claude-haiku-4-5-20251001 is still Active there but with a "not sooner than 2026-10-15" retirement,
// so set AI_HAIKU_MODEL=claude-haiku-5-5 when you are ready to move (needs a smoke test of the JSON-returning functions first).
const env = (k: string): string | undefined => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined) || undefined;

export const SONNET_MODEL: string = env('AI_SONNET_MODEL') || env('PI_SONNET_MODEL') || 'claude-sonnet-5-5';
export const HAIKU_MODEL: string = env('AI_HAIKU_MODEL') || 'claude-haiku-4-5-20251001';
