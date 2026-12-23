/** Parse a date-only string (YYYY-MM-DD or ISO starting with YYYY-MM-DD) in local time so UTC-5 never shifts it back 1 day. */
export const parseLocalDate = (raw: string | Date | null | undefined): Date | null => {
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

export const formatDate = (iso: string): string => {
  if (iso === 'flexible') return 'Flexible';
  const [year, month, day] = iso.split('T')[0].split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export const getMaxSearchDate = (plan: 'basic' | 'plus' | 'elite'): string => {
  const { BETA_MODE } = require('../constants/betaConfig');
  const p = BETA_MODE ? 'elite' : plan;
  const days = p === 'elite' ? 180 : p === 'plus' ? 90 : 30;
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split('T')[0];
};

export const getTierLimit = (plan: 'basic' | 'plus' | 'elite'): 30 | 90 | 180 => {
  const { BETA_MODE } = require('../constants/betaConfig');
  const p = BETA_MODE ? 'elite' : plan;
  if (p === 'elite') return 180;
  if (p === 'plus') return 90;
  return 30;
};

export const isAtLeast18 = (dob: string): boolean => {
  const [year, month, day] = dob.split('T')[0].split('-').map(Number);
  const today = new Date();
  const age = today.getFullYear() - year;
  const m = today.getMonth() + 1 - month;
  return age > 18 || (age === 18 && (m > 0 || (m === 0 && today.getDate() >= day)));
};

export const toISODate = (mmddyyyy: string): string => {
  const parts = mmddyyyy.split('/');
  if (parts.length !== 3) return '';
  return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
};

export const fromISODate = (iso: string): string => {
  if (!iso) return '';
  const parts = iso.split('T')[0].split('-');
  if (parts.length !== 3) return '';
  return `${parts[1]}/${parts[2]}/${parts[0]}`;
};

export function parseDate(dateStr: string | Date | null | undefined): Date | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return dateStr;
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatRelativeTime(dateStr: string | null | undefined): string {
  const date = parseDate(dateStr);
  if (!date) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}
