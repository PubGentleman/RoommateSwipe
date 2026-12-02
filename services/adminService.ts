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
  let query = supabase
    .from('users')
    .select('id, email, full_name, avatar_url, role, status, created_at, last_active_at, premium_until, onboarding_step, city, state')
    .neq('id', '00000000-0000-0000-0000-000000000001')
    .order('created_at', { ascending: false })
    .range(options.offset || 0, (options.offset || 0) + (options.limit || 50) - 1);

  if (options.search) {
    query = query.or(`full_name.ilike.%${options.search}%,email.ilike.%${options.search}%`);
  }

  if (options.filter === 'suspended') query = query.eq('status', 'suspended');
  else if (options.filter === 'banned') query = query.eq('status', 'banned');
  else if (options.filter === 'premium') query = query.not('premium_until', 'is', null).gte('premium_until', new Date().toISOString());

  const { data, count } = await withTimeout(query);
  return { users: data || [], count: count || 0 };
}

export async function getUserDetail(userId: string) {
  const { data } = await withTimeout(
    supabase
      .from('users')
      .select('*')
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
    .select(`
      *,
      reporter:users!reporter_id(id, full_name, avatar_url),
      reported_user:users!reported_user_id(id, full_name, avatar_url)
    `)
    .order('created_at', { ascending: false })
    .limit(100);

  if (statusFilter !== 'all') query = query.eq('status', statusFilter);

  const { data } = await withTimeout(query);
  return data || [];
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
    .select(`
      *,
      user:users!user_id(id, full_name, avatar_url, email)
    `)
    .order('created_at', { ascending: false })
    .limit(100);

  if (statusFilter !== 'all') query = query.eq('status', statusFilter);

  const { data } = await withTimeout(query);
  return data || [];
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
