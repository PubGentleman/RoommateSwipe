import { PUBLIC_WEB_ORIGIN } from '../utils/publicLinks';
import { supabase } from '../lib/supabase';
import * as Linking from 'expo-linking';

import { fetchMyUserRow, fetchOwnUserRowIfSelf, findReferrerId } from '../lib/publicColumns';
import { displayNameOf } from '../utils/displayName';
export interface Referral {
  id: string;
  referrerId: string;
  referredId?: string;
  referredEmail?: string;
  referredPhone?: string;
  referredName?: string;
  referredPhoto?: string;
  inviteMethod: string;
  status: string;
  rewardClaimed: boolean;
  rewardAmount: number;
  createdAt: string;
  signedUpAt?: string;
  onboardedAt?: string;
  subscribedAt?: string;
}

export interface ReferralStats {
  totalInvited: number;
  signedUp: number;
  onboarded: number;
  subscribed: number;
  totalCreditsEarned: number;
  currentCredits: number;
  nextMilestone: { milestone: string; description: string; progress: number; target: number } | null;
}

export interface RewardMilestone {
  milestone: string;
  rewardType: string;
  rewardValue: number | null;
  description: string;
}

export async function getMyReferralCode(userId: string): Promise<string> {
  const { data, error } = await fetchMyUserRow();
  if (error) throw error;
  return data?.referral_code || '';
}

export function getReferralLink(code: string): string {
  return PUBLIC_WEB_ORIGIN + '/invite/' + encodeURIComponent(code);
}

export function getReferralDeepLink(code: string): string {
  return Linking.createURL(`/invite/${code}`);
}

export async function trackInvite(
  referrerId: string,
  method: string,
  email?: string,
  phone?: string
) {
  let query = supabase
    .from('referrals')
    .select('id')
    .eq('referrer_id', referrerId);

  if (email) query = query.eq('referred_email', email);
  else if (phone) query = query.eq('referred_phone', phone);
  else return;

  const { data: existing } = await query.single();
  if (existing) return;

  const { error } = await supabase
    .from('referrals')
    .insert({
      referrer_id: referrerId,
      referred_email: email,
      referred_phone: phone,
      invite_method: method,
      status: 'invited',
    });
  if (error) console.warn('[Referral] Track invite failed:', error);
}

export async function trackLinkShare(referrerId: string, method: string) {
  await supabase
    .from('referrals')
    .insert({
      referrer_id: referrerId,
      invite_method: method,
      status: 'invited',
    });
}

/**
 * Credits, referral status changes and the referred_by_code link are written by server functions only
 * (users.referral_credits is a locked column). The caller is always the person being referred / spending.
 */
export async function processReferralSignup(newUserId: string, referralCode: string) {
  if (!newUserId || !referralCode) return;
  await claimPendingReferral();
}

/**
 * bugfix-batch-1222: claim the stored pending_referral_code for the signed-in user.
 * With email confirmation on, sign-up returns no session, so the claim at register() failed with "Not authenticated" and
 * the code used to be deleted anyway. Now the code is only removed once the server answered (claimed, or refused for good:
 * unknown code, own code, account older than 14 days, already referred). Social sign-ups never went through register();
 * AuthContext calls this on SIGNED_IN too.
 */
export async function claimPendingReferral(): Promise<void> {
  const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
  const code = await AsyncStorage.getItem('pending_referral_code');
  if (!code) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return; // not signed in yet: keep the code for the first sign-in
  const { error } = await supabase.rpc('claim_referral', { p_code: code });
  if (error && (String(error.code || '') === '28000' || /not authenticated|jwt|network|fetch/i.test(String(error.message || '')))) {
    console.warn('[Referral] claim failed, will retry:', error.message);
    return;
  }
  if (error) console.warn('[Referral] claim failed:', error.message);
  await AsyncStorage.removeItem('pending_referral_code');
}

export async function updateReferralProgress(userId: string, stage: 'onboarded' | 'subscribed') {
  if (!userId) return;
  const { error } = await supabase.rpc('advance_my_referral', { p_stage: stage });
  if (error) console.warn('[Referral] progress failed:', error.message);
}

export async function spendCredits(userId: string, amount: number, description: string) {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.rpc('spend_my_referral_credits', { p_amount: amount, p_description: description });
  if (error) throw new Error(error.message);
}

export async function getReferralStats(userId: string): Promise<ReferralStats> {
  const { data: referrals, error: refErr } = await supabase
    .from('referrals')
    .select('status')
    .eq('referrer_id', userId);
  if (refErr) throw refErr;

  const stats = {
    totalInvited: referrals?.length || 0,
    signedUp: referrals?.filter(r => ['signed_up', 'onboarded', 'subscribed'].includes(r.status)).length || 0,
    onboarded: referrals?.filter(r => ['onboarded', 'subscribed'].includes(r.status)).length || 0,
    subscribed: referrals?.filter(r => r.status === 'subscribed').length || 0,
  };

  const { data: user, error: userErr } = await fetchOwnUserRowIfSelf(userId);
  if (userErr) throw userErr;

  const { data: txs, error: txErr } = await supabase
    .from('credit_transactions')
    .select('amount')
    .eq('user_id', userId)
    .gt('amount', 0);
  if (txErr) throw txErr;

  const totalEarned = (txs || []).reduce((sum: number, tx: any) => sum + tx.amount, 0);

  const milestones = [
    { target: 1, milestone: 'first_signup', label: 'First friend signs up' },
    { target: 5, milestone: '5_referrals', label: '5 friends signed up' },
    { target: 10, milestone: '10_referrals', label: '10 friends signed up' },
    { target: 25, milestone: '25_referrals', label: '25 friends signed up' },
    { target: 50, milestone: '50_referrals', label: '50 friends signed up' },
  ];

  const nextMilestone = milestones.find(m => stats.signedUp < m.target);

  return {
    ...stats,
    totalCreditsEarned: totalEarned,
    currentCredits: user?.referral_credits || 0,
    nextMilestone: nextMilestone ? {
      milestone: nextMilestone.milestone,
      description: nextMilestone.label,
      progress: stats.signedUp,
      target: nextMilestone.target,
    } : null,
  };
}

export async function getMyReferrals(userId: string): Promise<Referral[]> {
  const { data } = await supabase
    .from('referrals')
    .select('*, referred:users!referred_id(id, display_name, avatar_url)')
    .eq('referrer_id', userId)
    .order('created_at', { ascending: false });

  return (data || []).map((r: any) => ({
    id: r.id,
    referrerId: r.referrer_id,
    referredId: r.referred_id,
    referredEmail: r.referred_email,
    referredPhone: r.referred_phone,
    referredName: displayNameOf(r.referred, ''),
    referredPhoto: r.referred?.avatar_url,
    inviteMethod: r.invite_method,
    status: r.status,
    rewardClaimed: r.reward_claimed,
    rewardAmount: r.reward_amount,
    createdAt: r.created_at,
    signedUpAt: r.signed_up_at,
    onboardedAt: r.onboarded_at,
    subscribedAt: r.subscribed_at,
  }));
}

export async function getRewardMilestones(): Promise<RewardMilestone[]> {
  const { data } = await supabase
    .from('referral_rewards')
    .select('milestone, reward_type, reward_value, reward_description')
    .eq('active', true);

  return (data || []).map((r: any) => ({
    milestone: r.milestone,
    rewardType: r.reward_type,
    rewardValue: r.reward_value,
    description: r.reward_description,
  }));
}
