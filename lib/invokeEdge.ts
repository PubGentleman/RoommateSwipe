import { supabase } from './supabase';

/**
 * Call a Supabase edge function and surface the real error message.
 * supabase-js hides the JSON body of non-2xx responses behind `error.context` (a Response);
 * this reads `{ error: string }` from it so screens can show what actually went wrong.
 */
export async function invokeEdge<T = any>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message: string = error.message || `${name} failed`;
    const ctx: any = (error as any).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = await ctx.json();
        if (parsed?.error && typeof parsed.error === 'string') message = parsed.error;
        else if (parsed?.message && typeof parsed.message === 'string') message = parsed.message;
      } catch { /* body was not JSON */ }
    }
    const err: any = new Error(message);
    err.status = ctx?.status;
    throw err;
  }
  if (data && typeof data === 'object' && (data as any).error) {
    throw new Error(String((data as any).error));
  }
  return data as T;
}
