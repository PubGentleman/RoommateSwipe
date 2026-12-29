import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { hostGroupLikeKey } from '../utils/hostGroupSwipeD3';

export const hostGroupLikesKey = (hostId: string) => '@rhome/host_group_likes:' + hostId;

export interface StoredHostGroupLike {
  groupId: string;
  listingId: string;
  listingShortName: string;
  groupName: string;
  createdAt: string;
}

export interface HostGroupLikeResult {
  mutual: boolean;
  inviteSent: boolean;
  stored: 'server' | 'local';
}

export interface HostGroupLikesState {
  available: boolean;
  likes: StoredHostGroupLike[];
  groupLikedPairs: Set<string>;
  mutualPairs: Set<string>;
}

function errorCode(e: any): string {
  return String(e?.code ?? '');
}

export function isMissingHostGroupRpc(e: any): boolean {
  const code = errorCode(e);
  if (code === 'PGRST202' || code === '42883') return true;
  const msg = String(e?.message ?? '');
  return /could not find the function/i.test(msg) && /host_like_group|host_group_likes_state/i.test(msg);
}

function isMissingHostGroupTable(e: any): boolean {
  const code = errorCode(e);
  return code === 'PGRST205' || code === '42P01';
}

function toError(e: any): Error {
  if (e instanceof Error) return e;
  const err: any = new Error(String(e?.message || 'Could not save your like. Please try again.'));
  err.code = e?.code;
  return err;
}

const pair = (e: { groupId: string; listingId: string }) => hostGroupLikeKey(e.groupId, e.listingId);

async function readLocal(hostId: string): Promise<StoredHostGroupLike[]> {
  try {
    const raw = await AsyncStorage.getItem(hostGroupLikesKey(hostId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((e) => e && e.groupId && e.listingId) : [];
  } catch {
    return [];
  }
}

async function saveLocal(hostId: string, entry: StoredHostGroupLike): Promise<void> {
  const local = await readLocal(hostId);
  if (!local.some((e) => pair(e) === pair(entry))) {
    await AsyncStorage.setItem(hostGroupLikesKey(hostId), JSON.stringify([entry, ...local]));
  }
}

/**
 * Ask an endpoint that exists both before and after the migration.
 * Missing capability means the client never requests the missing table or RPC.
 */
async function serverAvailable(): Promise<boolean> {
  const { data, error } = await (supabase as any).rpc('get_public_feature_flags');
  if (error) {
    if (isMissingHostGroupRpc(error)) return false;
    throw toError(error);
  }
  if (Array.isArray(data)) {
    return data.some((f: any) => f && f.key === 'host_group_likes_enabled' && f.value === true);
  }
  return !!data && typeof data === 'object' && (data as any).host_group_likes_enabled === true;
}

async function callLike(entry: StoredHostGroupLike): Promise<{ missing: true } | { missing: false; mutual: boolean; inviteSent: boolean }> {
  const { data, error } = await (supabase as any).rpc('host_like_group', {
    group_id: entry.groupId,
    listing_id: entry.listingId,
  });
  if (error) {
    // Only a missing RPC permits the device fallback.
    if (isMissingHostGroupRpc(error)) return { missing: true };
    throw toError(error);
  }
  if (!data || typeof data.mutual !== 'boolean') {
    throw new Error('Could not confirm your like. Please try again.');
  }
  return { missing: false, mutual: data.mutual, inviteSent: data.invite_sent === true };
}

export async function likeHostGroup(
  hostId: string,
  entry: StoredHostGroupLike,
  knownGroupLikedPairs: ReadonlySet<string> = new Set(),
): Promise<HostGroupLikeResult> {
  const localFallback = async (): Promise<HostGroupLikeResult> => {
    await saveLocal(hostId, entry);
    return { mutual: knownGroupLikedPairs.has(pair(entry)), inviteSent: false, stored: 'local' };
  };

  const available = await serverAvailable();
  if (!available) return localFallback();

  const result = await callLike(entry);
  if (result.missing) return localFallback();
  return { mutual: result.mutual, inviteSent: result.inviteSent, stored: 'server' };
}

export async function loadHostGroupLikes(
  hostId: string,
  listings: ReadonlyArray<{ id: string; shortName?: string }> = [],
): Promise<HostGroupLikesState> {
  const local = await readLocal(hostId);
  const fallback = (): HostGroupLikesState => ({
    available: false,
    likes: local,
    groupLikedPairs: new Set(),
    mutualPairs: new Set(),
  });

  let available = false;
  try {
    available = await serverAvailable();
  } catch {
    // Temporary failure: keep showing this device's data without changing it.
    return fallback();
  }
  if (!available) return fallback();

  // Upload likes made while the migration was not yet applied.
  if (local.length > 0) {
    const remaining: StoredHostGroupLike[] = [];
    for (let i = 0; i < local.length; i++) {
      const entry = local[i];
      try {
        const result = await callLike(entry);
        if (result.missing) {
          remaining.push(...local.slice(i));
          break;
        }
      } catch (e: any) {
        // Preserve likes after temporary failures. A permission error means the
        // listing or group is no longer available to this host.
        if (errorCode(e) !== '42501') remaining.push(entry);
      }
    }
    try {
      await AsyncStorage.setItem(hostGroupLikesKey(hostId), JSON.stringify(remaining));
    } catch { /* retry on next load; the RPC is idempotent */ }
  }

  const { data, error } = await (supabase as any).rpc('host_group_likes_state');
  if (error) {
    if (isMissingHostGroupRpc(error) || isMissingHostGroupTable(error)) return fallback();
    throw toError(error);
  }

  const likes: StoredHostGroupLike[] = [];
  const mutualPairs = new Set<string>();
  for (const r of Array.isArray(data?.likes) ? data.likes : []) {
    const groupId = String(r.group_id);
    const listingId = String(r.listing_id);
    const l: any = listings.find((x) => String(x.id) === listingId);
    const previous = local.find((x) => x.groupId === groupId && x.listingId === listingId);
    likes.push({
      groupId,
      listingId,
      listingShortName: l?.shortName || previous?.listingShortName || 'Your listing',
      groupName: previous?.groupName || 'Group',
      createdAt: String(r.created_at || new Date().toISOString()),
    });
    if (r.mutual === true) mutualPairs.add(hostGroupLikeKey(groupId, listingId));
  }

  for (const entry of await readLocal(hostId)) {
    if (!likes.some((x) => pair(x) === pair(entry))) likes.push(entry);
  }

  const groupLikedPairs = new Set<string>();
  for (const p of Array.isArray(data?.group_liked) ? data.group_liked : []) {
    if (p?.group_id && p?.listing_id) groupLikedPairs.add(hostGroupLikeKey(String(p.group_id), String(p.listing_id)));
  }
  return { available: true, likes, groupLikedPairs, mutualPairs };
}
