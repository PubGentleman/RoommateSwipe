// Test double for lib/supabase: records calls, never touches a network.
export const calls: any[] = [];
const chain = (table: string): any => {
  const q: any = { table, filters: [] as any[] };
  const ret = new Proxy(q, {
    get(t, prop: string) {
      if (prop === 'then') return (res: any) => res({ data: t.result ?? [], error: null });
      if (prop === 'single' || prop === 'maybeSingle') return () => Promise.resolve({ data: t.single ?? null, error: null });
      return (...args: any[]) => { calls.push({ table, op: prop, args }); return ret; };
    },
  });
  return ret;
};
export const supabase: any = {
  from: (t: string) => chain(t),
  rpc: (fn: string, args?: any) => {
    calls.push({ rpc: fn, args });
    const res = { data: true, error: null };
    const p: any = Promise.resolve(res);
    p.single = () => Promise.resolve({ data: null, error: null });
    p.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return p;
  },
  functions: { invoke: async (name: string, opts: any) => { calls.push({ fn: name, opts }); return { data: {}, error: null }; } },
  auth: { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }) },
};
export default supabase;
