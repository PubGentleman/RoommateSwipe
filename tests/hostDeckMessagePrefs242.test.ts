import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (...a: any[]) => rpc(...a) } }));

import {
  canOfferSuperToRenter,
  emptyHostDeckMessagePrefs,
  fetchHostDeckMessagePrefs,
  showsOpenToHostLabel,
} from '../services/hostDeckMessagePrefs';

describe('host deck message prefs (CTO-242 fix 1)', () => {
  beforeEach(() => { rpc.mockReset(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it('calls the narrow RPC, not the restricted users columns', async () => {
    rpc.mockResolvedValue({ data: [{ renter_id: 'a', open_to_host_messages: true, accept_super_messages: true }], error: null });
    const p = await fetchHostDeckMessagePrefs(['a']);
    expect(rpc).toHaveBeenCalledWith('get_host_deck_message_prefs', { p_renter_ids: ['a'] });
    expect(p.known).toBe(true);
    expect(showsOpenToHostLabel(p, 'a')).toBe(true);
    expect(canOfferSuperToRenter(p, 'a', false)).toBe(true);
  });

  it('never offers Super to a renter who opted out, even if they showed interest', async () => {
    rpc.mockResolvedValue({ data: [{ renter_id: 'b', open_to_host_messages: true, accept_super_messages: false }], error: null });
    const p = await fetchHostDeckMessagePrefs(['b']);
    expect(canOfferSuperToRenter(p, 'b', true)).toBe(false);
    expect(canOfferSuperToRenter(p, 'b', false)).toBe(false);
  });

  it('treats a missing accept flag as opted out', async () => {
    rpc.mockResolvedValue({ data: [{ renter_id: 'c', open_to_host_messages: true, accept_super_messages: null }], error: null });
    const p = await fetchHostDeckMessagePrefs(['c']);
    expect(canOfferSuperToRenter(p, 'c', true)).toBe(false);
  });

  it('treats renters missing from the response (blocked or hidden) as unknown', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const p = await fetchHostDeckMessagePrefs(['d']);
    expect(canOfferSuperToRenter(p, 'd', true)).toBe(false);
    expect(showsOpenToHostLabel(p, 'd')).toBe(false);
  });

  it('fails safe and logs when the RPC is not deployed yet (PGRST202)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    const p = await fetchHostDeckMessagePrefs(['a']);
    expect(p.known).toBe(false);
    expect(canOfferSuperToRenter(p, 'a', true)).toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });

  it('fails safe and logs when the call throws', async () => {
    rpc.mockRejectedValue(new Error('network'));
    const p = await fetchHostDeckMessagePrefs(['a']);
    expect(p.known).toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });

  it('splits lists over 100 ids into bounded calls', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const ids = Array.from({ length: 150 }, (_, i) => 'id' + i);
    await fetchHostDeckMessagePrefs(ids);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0][1].p_renter_ids).toHaveLength(100);
    expect(rpc.mock.calls[1][1].p_renter_ids).toHaveLength(50);
  });

  it('starts unknown before any response', () => {
    const p = emptyHostDeckMessagePrefs(false);
    expect(canOfferSuperToRenter(p, 'a', true)).toBe(false);
  });
});
