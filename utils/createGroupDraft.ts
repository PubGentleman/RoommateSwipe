/**
 * Create Group draft auto-save (Dec 28 2026): keep a half-finished Create Group form (name, basics, size, description,
 * vibes, selected renters, outside invites) when the renter leaves the screen and comes back.
 * AsyncStorage is localStorage on the website and device storage on iOS/Android. One key per user, so a shared
 * computer never shows one person's draft to another. Pure helpers are separate from storage for unit tests.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ExternalInvite, GroupSizeChoice } from './streamlinedCreateGroup';

export const CREATE_GROUP_DRAFT_VERSION = 1;
/** Drafts older than this are ignored and removed on load. */
export const CREATE_GROUP_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface CreateGroupDraft {
  name: string;
  description: string;
  vibes: string[];
  city: string;
  budgetMin: string;
  budgetMax: string;
  neighborhoods: string[];
  neighborhoodText: string;
  moveIn: string;
  basicsTouched: boolean;
  size: GroupSizeChoice;
  sizeTouched: boolean;
  selected: string[];
  /** Names/sources of selected renters so restored selections still show a name before lists reload. */
  selectedRenters: { id: string; name: string; source: 'match' | 'chat' | 'discover' }[];
  external: ExternalInvite[];
  showExtras: boolean;
}

export function createGroupDraftKey(userId: string): string {
  return '@rhome/create-group-draft:' + userId;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

/** A draft is worth keeping only if the renter actually typed or picked something. */
export function isCreateGroupDraftMeaningful(d: Partial<CreateGroupDraft> | null | undefined, routeSelected: readonly string[] = []): boolean {
  if (!d) return false;
  if (str(d.name).trim() || str(d.description).trim()) return true;
  if ((d.vibes || []).length || (d.external || []).length) return true;
  if (d.basicsTouched || d.sizeTouched) return true;
  const sel = d.selected || [];
  if (sel.some((id) => !routeSelected.includes(id))) return true;
  return false;
}

export function serializeCreateGroupDraft(d: CreateGroupDraft, now: number = Date.now()): string {
  return JSON.stringify({ v: CREATE_GROUP_DRAFT_VERSION, savedAt: now, data: d });
}

export function parseCreateGroupDraft(raw: string | null | undefined, now: number = Date.now()): CreateGroupDraft | null {
  if (!raw) return null;
  let o: any;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o !== 'object' || o.v !== CREATE_GROUP_DRAFT_VERSION) return null;
  const savedAt = Number(o.savedAt);
  if (!Number.isFinite(savedAt) || now - savedAt > CREATE_GROUP_DRAFT_TTL_MS) return null;
  const d = o.data;
  if (!d || typeof d !== 'object') return null;
  const size = d.size === 2 || d.size === 3 || d.size === 4 ? d.size : 3;
  const src = (x: unknown) => (x === 'match' || x === 'chat' || x === 'discover' ? x : 'match');
  return {
    name: str(d.name).slice(0, 60),
    description: str(d.description).slice(0, 300),
    vibes: strArr(d.vibes),
    city: str(d.city),
    budgetMin: str(d.budgetMin),
    budgetMax: str(d.budgetMax),
    neighborhoods: strArr(d.neighborhoods),
    neighborhoodText: str(d.neighborhoodText),
    moveIn: str(d.moveIn),
    basicsTouched: !!d.basicsTouched,
    size,
    sizeTouched: !!d.sizeTouched,
    selected: [...new Set(strArr(d.selected))],
    selectedRenters: Array.isArray(d.selectedRenters)
      ? d.selectedRenters.filter((r: any) => r && typeof r.id === 'string').map((r: any) => ({ id: r.id, name: str(r.name), source: src(r.source) }))
      : [],
    external: Array.isArray(d.external)
      ? d.external.filter((x: any) => x && typeof x.value === 'string' && (x.type === 'email' || x.type === 'phone'))
        .map((x: any, i: number) => ({ id: typeof x.id === 'string' ? x.id : 'draft-' + i, value: x.value, type: x.type }))
      : [],
    showExtras: !!d.showExtras,
  };
}

export async function loadCreateGroupDraft(userId: string | null | undefined): Promise<CreateGroupDraft | null> {
  if (!userId) return null;
  try {
    const key = createGroupDraftKey(userId);
    const raw = await AsyncStorage.getItem(key);
    const d = parseCreateGroupDraft(raw);
    if (raw && !d) await AsyncStorage.removeItem(key);
    return d;
  } catch {
    return null;
  }
}

export async function saveCreateGroupDraft(userId: string | null | undefined, d: CreateGroupDraft): Promise<void> {
  if (!userId) return;
  try { await AsyncStorage.setItem(createGroupDraftKey(userId), serializeCreateGroupDraft(d)); } catch { /* best effort */ }
}

export async function clearCreateGroupDraft(userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  try { await AsyncStorage.removeItem(createGroupDraftKey(userId)); } catch { /* best effort */ }
}
