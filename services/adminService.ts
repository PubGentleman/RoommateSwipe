import { USER_PUBLIC_SELECT } from '../lib/publicColumns';
import { fetchAdminNames } from './adminNames';
import { supabase } from '../lib/supabase';
import { withTimeout } from '../utils/asyncHelpers';

export async function getDashboardStats() {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [totalUsers, activeUsers, newToday, newWeek, newMonth, totalMatches, openSupport] = await Promise.all([
    withTimeout(supabase.from('users').select('id', { count: 'exact', head: true })),
    withTimeout(supabase.from('users').select('id', { count: 'exact', head: true }).gte('last_active_at', sevenDaysAgo)),
    withTimeout(supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', todayStart)),
    withTimeout(supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', weekStart)),
    withTimeout(supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', monthStart)),
    withTimeout(supabase.from('matches').select('id', { count: 'exact', head: true }).eq('status', 'matched')),
    withTimeout(supabase.from('matches').select('id', { count: 'exact', head: true }).eq('is_support_thread', true).eq('support_status', 'open')),
  ]);

  return {
    totalUsers: totalUsers.count || 0,
    activeUsers: activeUsers.count || 0,
    newToday: newToday.count || 0,
    newWeek: newWeek.count || 0,
    newMonth: newMonth.count || 0,
    totalMatches: totalMatches.count || 0,
    openSupport: openSupport.count || 0,
  };
}

export async function getUsers(options: {
  search?: string;
  limit?: number;
  offset?: number;
  filter?: 'all' | 'premium' | 'free' | 'suspended' | 'banned';
}) {
  // Staff list through the gated RPC (it returns real names and e-mail for staff only); `users.email` and the name columns are not readable by direct select.
  const { data, error } = await withTimeout(
    supabase.rpc('admin_search_users', { p_query: options.search || null, p_limit: options.limit || 50, p_offset: options.offset || 0 })
  );
  if (error) throw new Error(error.message);
  const payload: any = data || {};
  let users: any[] = (payload.rows || []).filter((u: any) => u.id !== '00000000-0000-0000-0000-000000000001');
  if (options.filter === 'suspended') users = users.filter((u) => u.status === 'suspended');
  else if (options.filter === 'banned') users = users.filter((u) => u.status === 'banned');
  else if (options.filter === 'premium') users = users.filter((u) => u.premium_until && new Date(u.premium_until) >= new Date());
  return { users, count: payload.total || 0 };
}

export async function getUserDetail(userId: string) {
  const { data } = await withTimeout(
    supabase
      .from('users')
      .select(USER_PUBLIC_SELECT)
      .eq('id', userId)
      .single()
  );
  return data;
}

export async function updateUserStatus(userId: string, status: 'active' | 'suspended' | 'banned') {
  const { error } = await withTimeout(
    supabase.rpc('admin_set_user_status', { p_user_id: userId, p_status: status })
  );
  if (error) throw new Error(error.message);
}

export async function grantPremium(userId: string, durationMonths: number) {
  const premiumUntil = new Date();
  premiumUntil.setMonth(premiumUntil.getMonth() + durationMonths);
  const { error } = await withTimeout(
    supabase.rpc('admin_set_user_premium', { p_user_id: userId, p_until: premiumUntil.toISOString() })
  );
  if (error) throw new Error(error.message);
}

export async function revokePremium(userId: string) {
  const { error } = await withTimeout(
    supabase.rpc('admin_set_user_premium', { p_user_id: userId, p_until: null })
  );
  if (error) throw new Error(error.message);
}

export async function getReports(statusFilter: 'pending' | 'reviewed' | 'dismissed' | 'actioned' | 'all' = 'all') {
  let query = supabase
    .from('reports')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (statusFilter !== 'all') query = query.eq('status', statusFilter);

  const { data } = await withTimeout(query);
  const rows: any[] = data || [];
  // Names for staff only, through admin_user_names (the users embed needs full_name, which is not readable by direct select).
  const names = await fetchAdminNames(rows.flatMap((r) => [r.reporter_id, r.reported_type === 'user' ? r.reported_id : r.reported_user_id]));
  const ref = (id?: string | null) => (id && names[id] ? { id, full_name: names[id].full_name, avatar_url: names[id].avatar_url } : null);
  return rows.map((r) => ({ ...r, reporter: ref(r.reporter_id), reported_user: ref(r.reported_type === 'user' ? r.reported_id : r.reported_user_id) }));
}

export async function updateReportStatus(reportId: string, status: string, adminNotes?: string, reviewedBy?: string) {
  const { error } = await withTimeout(
    supabase.from('reports').update({
      status,
      admin_notes: adminNotes || null,
      reviewed_at: new Date().toISOString(),
      reviewed_by: reviewedBy,
    }).eq('id', reportId)
  );
  if (error) throw new Error(error.message);
}

export async function getAppConfig() {
  const { data } = await withTimeout(
    supabase.from('app_config').select('*').order('key')
  );
  return data || [];
}

export async function updateAppConfig(key: string, value: boolean, userId: string) {
  const { error } = await withTimeout(
    supabase.from('app_config').upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
      updated_by: userId,
    })
  );
  if (error) throw new Error(error.message);
}

export async function getNotificationsLog() {
  const { data } = await withTimeout(
    supabase.from('notifications_log').select('*').order('created_at', { ascending: false }).limit(50)
  );
  return data || [];
}

export async function createNotification(notification: {
  title: string;
  body: string;
  target: string;
  target_users?: string[];
  deep_link?: string;
  scheduled_for?: string;
  created_by: string;
}) {
  const { data, error } = await withTimeout(
    supabase.from('notifications_log').insert({
      ...notification,
      sent_at: notification.scheduled_for ? null : new Date().toISOString(),
    }).select('*').single()
  );
  if (error) throw new Error(error.message);
  return data;
}

export async function getPhotoModeration(statusFilter: 'pending' | 'approved' | 'rejected' | 'all' = 'pending') {
  let query = supabase
    .from('photo_moderation')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (statusFilter !== 'all') query = query.eq('status', statusFilter);

  const { data } = await withTimeout(query);
  const rows: any[] = data || [];
  const names = await fetchAdminNames(rows.map((r) => r.user_id));
  return rows.map((r) => ({ ...r, user: names[r.user_id] ? { id: r.user_id, full_name: names[r.user_id].full_name, avatar_url: names[r.user_id].avatar_url, email: names[r.user_id].email } : null }));
}

export async function moderatePhoto(photoId: string, status: 'approved' | 'rejected', reason?: string, reviewedBy?: string) {
  const { error } = await withTimeout(
    supabase.from('photo_moderation').update({
      status,
      rejection_reason: reason || null,
      reviewed_by: reviewedBy,
      reviewed_at: new Date().toISOString(),
    }).eq('id', photoId)
  );
  if (error) throw new Error(error.message);
}
