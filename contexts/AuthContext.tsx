import { requirePersistedOnboardingStep, toPersistedOnboardingStep } from '../utils/onboardingStep';
import { consentFieldsFromRow } from '../utils/legalConsent';
import { scheduleOutsideAuthLock, isDeletedAuthUserInsertError } from '../utils/authBootstrap';
import { isInvalidAuthError } from '../utils/authErrors';
import { formatAuthErrorMessage, SIGNUP_BUSY_MESSAGE, SIGNIN_BUSY_MESSAGE } from '../utils/authErrorMessage';
import { clearPendingAuthEmails, createExistingSignupError, setResetSentEmail, setVerificationPendingEmail } from '../utils/authRecoveryGuidance';
import { consumePendingSocialSignup, isNewSocialAccount } from '../utils/pendingSocialSignup';
import { ACTIVITY_WRITE_THROTTLE_MS, AUTH_LOAD_COOLDOWN_MS, shouldRunThrottled, shouldSkipAuthLoad, clearThrottleKey } from '../utils/requestThrottle';
import { extendRepersistGuard, forceLocalSignOut, supabaseAuthStorageKey } from '../utils/authSignOut';
import { clearAccountDeletedNotice, peekAccountDeletedNotice, storeAccountDeletedNotice } from '../utils/postDeleteNotice';
import { pickAvatar, avatarForPhotos } from '../utils/avatar';
import { monthlyDollars, annualDollars } from '../utils/planPrice';
import { upsertStarterProfile } from '../lib/starterProfile';
import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Alert, AppState, AppStateStatus, Linking, Platform } from 'react-native';
import { parseNativeRecoveryLink, resolveNativeRecoveryLink, exchangePkceCodeWithoutSaving, requestNativePasswordReset, revokeUnusedRecoverySession } from '../utils/nativePasswordRecovery';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StorageService } from '../utils/storage';
import { reportUser as moderationReportUser } from '../services/moderationService';
import { getDailyColdMessageLimit, getDailyColdMessageCount } from '../utils/messagingUtils';
import { User, Notification, TeamMember } from '../types/models';
import { supabase, isSupabaseConfigured, consumeInitialPasswordRecovery } from '../lib/supabase';
import {
  isPasswordRecoveryActive,
  setPasswordRecoveryActive,
  parseUnconsumedAuthCallback,
  stripAuthCallbackParams,
  storeAuthLoginNotice,
  getWebEmailRedirectUrl,
} from '../utils/authCallbackUrl';
import { stripLockedUserColumns, SUBSCRIPTION_READ_COLUMNS } from '../lib/lockedColumns';
import type { Session } from '@supabase/supabase-js';
import { deactivateExpiredBoosts } from '../services/boostService';
import { getAgentPlanLimits, getAgentListingLimitMessage, type AgentPlan } from '../constants/planLimits';
import { identifyUser as rcIdentifyUser, logoutRevenueCat as rcLogout } from '../lib/revenueCat';
import { setSentryUser, clearSentryUser } from '../lib/sentry';
import { processReferralCommission } from '../services/affiliateService';
import { registerForPushNotifications, removePushToken } from '../services/pushNotificationService';
import { createErrorHandler } from '../utils/errorLogger';
import { navigationRef } from '../navigation/navigationRef';
import { resetUrlAfterCrossTabSignOut, type CrossTabNavLike, type CrossTabWindowLike } from '../utils/crossTabSignOutUrl';
import { showUserNotice, PROFILE_SAVE_FAILED_TEXT, ACCOUNT_LOAD_FAILED_TEXT } from '../lib/userNotice';
import { withTimeout } from '../utils/asyncHelpers';
import { BETA_MODE } from '../constants/betaConfig';
import { markPresenceOfflineBeforeSignOut } from '../services/presenceService';
import { getMySuperInterestBalance, type SuperInterestBalance } from '../services/superInterestCreditsService';

import { fetchMyUserRow, fetchMyProfileRow } from '../lib/publicColumns';
import { invokeEdge } from '../lib/invokeEdge';
import { revokeAppleTokenBeforeDelete } from '../services/appleRevoke';
import { nameFromMetadata } from '../lib/socialAuthConfig';
import { resolveAppRole, isHostSide, initialActiveMode } from '../utils/roleAccess';
import { displayAgeOf, ownAgeSyncValue } from '../utils/ageDisplay';
import { RENTER_PAYMENTS_ENABLED, RENTER_UPGRADES_COMING_COPY } from '../supabase/functions/_shared/pricing.ts';

function betaPlan(plan: string): string {
  if (BETA_MODE) return 'elite';
  return plan;
}

export type UserRole = 'renter' | 'host';

export function getInitialRoute(user: User): 'HostTabs' | 'RenterTabs' {
  return isHostSide(resolveAppRole(user)) ? 'HostTabs' : 'RenterTabs';
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string, role: UserRole, hostType?: 'individual' | 'agent' | 'company' | null, companyName?: string, firstName?: string, lastName?: string, birthday?: string) => Promise<{ needsEmailConfirmation: boolean; email: string }>;
  logout: () => Promise<void>;
  abandonSignup: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  passwordRecoveryMode: boolean;
  clearPasswordRecovery: () => void;
  upgradeToPlus: (billingCycle?: 'monthly' | '3month' | 'annual', stripeSubscriptionId?: string) => Promise<void>;
  upgradeToElite: (billingCycle?: 'monthly' | '3month' | 'annual', stripeSubscriptionId?: string) => Promise<void>;
  downgradeToPlan: (plan: 'basic' | 'plus') => Promise<void>;
  cancelSubscription: () => Promise<void>;
  cancelSubscriptionAtPeriodEnd: () => Promise<void>;
  reactivateSubscription: () => Promise<void>;
  getSubscriptionDetails: () => { nextRenewalDate: string; renewalAmount: number; billingCycle: string; billingHistory: Array<{ date: string; amount: number; description: string }> };
  updateUser: (updates: Partial<User>) => Promise<void>;
  /**
   * Birthday gate only: records in LOCAL state (and local storage) a birthday the server already confirmed via
   * submit_my_birthday ('ok' or 'already_set'). Never writes users.birthday, so the set-once server rule stays intact.
   */
  applyServerBirthday: (birthday: string) => Promise<void>;
  /** Local-only mirror of profileData updates already persisted elsewhere (e.g. saveRenterIntentStrict). Zero server write. */
  applyLocalProfileData: (partial: Record<string, any>) => Promise<void>;
  blockUser: (blockedUserId: string) => Promise<void>;
  unblockUser: (blockedUserId: string) => Promise<void>;
  reportUser: (reportedUserId: string, reason: string) => Promise<void>;
  isUserBlocked: (otherUserId: string) => boolean;
  incrementMessageCount: () => Promise<void>;
  canSendMessage: () => boolean;
  activateBoost: (durationHours?: number) => Promise<{ success: boolean; message: string }>;
  canBoost: () => { canBoost: boolean; reason?: string; requiresPayment?: boolean; nextAvailableAt?: string; hasFreeBoost?: boolean };
  checkAndUpdateBoostStatus: () => Promise<void>;
  purchaseBoost: (price?: number, durationHours?: number) => Promise<{ success: boolean; message: string }>;
  purchaseUndoPass: () => Promise<{ success: boolean; message: string }>;
  hasActiveUndoPass: () => boolean;
  canRewind: () => { canRewind: boolean; remaining: number; limit: number; message?: string };
  useRewind: () => Promise<void>;
  canSuperLike: () => { canSuperLike: boolean; remaining: number; limit: number; message?: string };
  useSuperLike: () => Promise<void>;
  getActiveChatLimit: () => number;
  canStartNewChat: (conversationId: string) => Promise<{ canStart: boolean; limit: number; current: number; reason?: string }>;
  incrementActiveChatCount: (conversationId: string) => Promise<void>;
  isBasicUser: () => boolean;
  isPlaceSeeker: () => boolean;
  canViewListing: () => { canView: boolean; remaining: number; limit: number; message?: string };
  useListingView: () => Promise<void>;
  canSendInterest: () => Promise<{ canSend: boolean; remaining: number; reason?: string }>;
  canSendSuperInterest: () => { canSend: boolean; remaining: number; reason?: string };
  useSuperInterestCredit: () => Promise<void>;
  canSendColdMessage: () => Promise<{ canSend: boolean; remaining: number; reason?: string }>;
  useColdMessage: () => Promise<void>;
  canAskPi: (mode: 'general' | 'listing_advisor' | 'price_analysis' | 'photo_analysis' | 'compatibility') => { canAsk: boolean; remaining: number; limit: number; message?: string };
  incrementPiUsage: (mode: 'listing_advisor' | 'price_analysis' | 'photo_analysis' | 'compatibility') => Promise<void>;
  getSuperInterestCount: () => number;
  upgradeHostPlan: (plan: string, billingCycle?: 'monthly' | '3month' | 'annual') => Promise<void>;
  downgradeHostPlan: (plan: string) => Promise<void>;
  getHostPlan: () => string;
  canAddListing: (currentCount: number) => { allowed: boolean; limit: number; reason?: string };
  canRespondToInquiry: () => Promise<{ allowed: boolean; remaining: number; limit: number; reason?: string }>;
  useInquiryResponse: () => Promise<void>;
  purchaseListingBoost: (propertyId: string) => Promise<{ success: boolean; message: string }>;
  purchaseHostVerification: () => Promise<{ success: boolean; message: string }>;
  /** CTO-60: record Terms/Privacy acceptance on the server (draft 181) and update the signed-in user. Throws on failure. */
  acceptTerms: (version: string, piChatLearning: boolean, piAiSummaryAllowed?: boolean | null) => Promise<void>;
  purchaseSuperInterest: () => Promise<{ success: boolean; message: string }>;
  superInterestServerBalance: SuperInterestBalance | null;
  refreshSuperInterestBalance: () => Promise<SuperInterestBalance | null>;
  completeOnboardingStep: (step: 'profile' | 'hostType' | 'plan' | 'complete') => Promise<void>;
  cancelHostSubscriptionAtPeriodEnd: () => Promise<void>;
  reactivateHostSubscription: () => Promise<void>;
  softDeleteAccount: () => Promise<void>;
  recoverDeletedAccount: () => Promise<void>;
  updateLastActive: () => Promise<void>;
  activeMode: 'renter' | 'host';
  canSwitchMode: boolean;
  isFirstTimeHost: boolean;
  switchMode: (mode: 'renter' | 'host') => Promise<void>;
  completeHostOnboarding: () => Promise<void>;
  getTeamMembers: () => Promise<TeamMember[]>;
  inviteTeamMember: (email: string, name: string, role: 'admin' | 'member' | 'agent', agentLicenseNumber?: string) => Promise<void>;
  resendTeamInvite: (member: TeamMember) => Promise<void>;
  removeTeamMember: (memberId: string) => Promise<void>;
  updateTeamMemberRole: (memberId: string, role: 'admin' | 'member' | 'agent') => Promise<void>;
  getTeamSeatLimit: () => number;
  teamRole: 'owner' | 'admin' | 'member' | 'agent' | null;
  canInviteMembers: boolean;
  canManageBilling: boolean;
  canDeleteListings: boolean;
  canRespondToInquiries: boolean;
  refreshSession: (session: any, epoch?: number, opts?: { force?: boolean }) => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);

  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  // Latest user, for auth callbacks registered once at mount (their `user` would be stale).
  const userRef = useRef<User | null>(null);
  useEffect(() => { userRef.current = user; }, [user]);
  const initialLoadDoneRef = useRef(false);
  const initialLoadPromiseRef = useRef<Promise<void> | null>(null);
  // Sign-out race guard (Dec 24 2026): bumped when a sign-out starts and again when it ends. A user load that started
  // under an older value (initial load, background sync, TOKEN_REFRESHED, ...) must not put the signed-out user back.
  const authEpochRef = useRef(0);
  const staleUserSignOutRef = useRef(false);
  // In-flight dedupe & cooldown for loadUserFromSupabase so rapid auth events cannot storm the pool.
  const inFlightAuthLoadsRef = useRef<Map<string, Promise<void>>>(new Map());
  const lastAuthLoadAtRef = useRef<Map<string, number>>(new Map());
  const beginSignOut = () => { authEpochRef.current += 1; };
  const endSignOut = () => { authEpochRef.current += 1; };

  useEffect(() => {
    const mountEpoch = authEpochRef.current;
    initialLoadPromiseRef.current = loadUser(mountEpoch).finally(() => {
      initialLoadDoneRef.current = true;
    });

    if (!isSupabaseConfigured) return;

    const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
    const { data: { subscription: authSubscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (Platform.OS === 'web' && session && (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY')) {
          clearPendingAuthEmails();
        }
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session) {
          if (!initialLoadDoneRef.current) return;
          const epochAtEvent = authEpochRef.current;
          // QA Pass 14 Bug #1: NEVER await Supabase queries inside onAuthStateChange.
          // @supabase/auth-js@2.99.0 awaits callbacks while holding Navigator Lock, deadlocking the tab.
          const t = scheduleOutsideAuthLock(() => {
            pendingTimers.delete(t);
            if (epochAtEvent !== authEpochRef.current) return;
            void loadUserFromSupabase(session, epochAtEvent, { force: false }).then(() => {
              if (event === 'SIGNED_IN') {
                if (epochAtEvent !== authEpochRef.current) return;
                // bugfix-batch-1222: referral links. Claims a stored invite code after email confirmation or social sign-in.
                import('../services/profileBoostGrantsService').then(({ claimPendingReferralBoost }) => claimPendingReferralBoost()).catch(() => {});
              }
            }).catch(() => {});
          });
          pendingTimers.add(t);
        } else if (event === 'SIGNED_OUT') {
          staleUserSignOutRef.current = false;
          setPasswordRecoveryActive(false);
          setPasswordRecoveryMode(false);
          setUser(null);
        } else if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryActive(true);
          setPasswordRecoveryMode(true);
        }
      }
    );

    // qa17 Bug C: when another tab signs out and the server logout fails, supabase-js never emits SIGNED_OUT here, but
    // that tab removes the stored 'sb-<ref>-auth-token'. Listen for that removal and leave the signed-in UI right away.
    let onStorage: ((e: StorageEvent) => void) | null = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const base = supabaseAuthStorageKey(process.env.EXPO_PUBLIC_SUPABASE_URL);
      onStorage = (e: StorageEvent) => {
        if (!base) return;
        const isTokenKey = !!e.key && (e.key === base || e.key.startsWith(base + '.'));
        const removed = (isTokenKey && !e.newValue) || e.key === null;
        if (!removed) return;
        try {
          // Still signed in here (e.g. localStorage.clear() followed by a new sign-in, or only a chunk removed): ignore.
          if (window.localStorage.getItem(base)) return;
          for (let i = 0; i < 3; i += 1) if (window.localStorage.getItem(base + '.' + i)) return;
        } catch { /* storage blocked */ }
        if (!userRef.current) return;
        // Invalidate loads that are still running so they cannot sign the person back in. Do not write to storage.
        authEpochRef.current += 1;
        setUser(null);
        setIsLoading(false);
        // Also reset the address bar to '/'. A single replaceState here was undone by React Navigation linking, which
        // re-syncs the kept route (e.g. /WebMyListings) once the signed-out stack mounts; the helper waits for that.
        try {
          resetUrlAfterCrossTabSignOut(navigationRef as unknown as CrossTabNavLike, window as unknown as CrossTabWindowLike, {
            // userRef only updates after the re-render, so check the stored token instead: stop if a new sign-in stored one.
            isSignedInAgain: () => {
              const base = supabaseAuthStorageKey(process.env.EXPO_PUBLIC_SUPABASE_URL);
              if (!base) return false;
              try {
                if (window.localStorage.getItem(base)) return true;
                for (let i = 0; i < 3; i += 1) if (window.localStorage.getItem(base + '.' + i)) return true;
              } catch { /* storage blocked */ }
              return false;
            },
          });
        } catch { /* ignore */ }
      };
      window.addEventListener('storage', onStorage);
    }

    return () => {
      for (const t of pendingTimers) clearTimeout(t);
      pendingTimers.clear();
      authSubscription.unsubscribe();
      if (onStorage && typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Native reset links: only a PKCE ?code= from a reset this device requested may start password recovery.
  // Raw access/refresh tokens in a link are rejected, and a link never replaces a different signed-in account.
  useEffect(() => {
    if (Platform.OS === 'web' || !isSupabaseConfigured) return;
    let active = true;
    const handled = new Set<string>();
    let queue: Promise<void> = Promise.resolve();
    const handle = (url: string | null) => {
      if (!url || !parseNativeRecoveryLink(url) || handled.has(url)) return;
      handled.add(url);
      queue = queue.then(async () => {
        await initialLoadPromiseRef.current;
        if (!active) return;
        try {
          const outcome = await resolveNativeRecoveryLink(url, {
            exchange: (code, verifier) => exchangePkceCodeWithoutSaving(code, verifier),
            revokeUnusedSession: (unused) => revokeUnusedRecoverySession(unused),
            currentSession: async () => {
              const { data } = await supabase.auth.getSession();
              return data?.session ?? null;
            },
          });
          if (outcome.status === 'ignored') return;
          if (outcome.status === 'invalid') throw new Error('Invalid recovery link');
          const epoch = authEpochRef.current;
          if (outcome.sameUserSignedIn) {
            // Same account is already signed in: keep its session and just enter recovery mode.
            if (!active || epoch !== authEpochRef.current) return;
            setPasswordRecoveryActive(true);
            setPasswordRecoveryMode(true);
            return;
          }
          const { data, error } = await supabase.auth.setSession({
            access_token: outcome.session.access_token,
            refresh_token: outcome.session.refresh_token,
          });
          if (error || !data.session) throw new Error('Invalid recovery link');
          if (!active || epoch !== authEpochRef.current) return;
          setPasswordRecoveryActive(true);
          setPasswordRecoveryMode(true);
          await loadUserFromSupabase(data.session, epoch, { force: true });
        } catch {
          if (active) {
            Alert.alert(
              'Reset link invalid or expired',
              'Request a new password reset email using Forgot password on the login screen, on this device.',
            );
          }
        }
      }).catch(() => {});
    };
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    Linking.getInitialURL().then(async (url) => {
      handle(url);
      // Cold start after a native Google/Facebook browser sign-in: only a PKCE ?code= with this device's pending attempt.
      if (url && !parseNativeRecoveryLink(url)) {
        // Wait for the initial user load, like the reset handler, so this cannot race it.
        try { await initialLoadPromiseRef.current; } catch { /* ignore */ }
        if (!active) return;
        try {
          const { completeNativeSocialColdStart } = await import('../services/socialAuthService');
          await completeNativeSocialColdStart(url, { waitForInitialLoad: () => initialLoadPromiseRef.current });
        } catch { /* ignore */ }
      }
    }).catch(() => {});
    return () => {
      active = false;
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (user?.id) {
      registerForPushNotifications(user.id).catch((e) =>
        console.warn('[Auth] Push registration failed:', e)
      );
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) return;
    const channel = supabase
      .channel(`user-prefs-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'users',
          filter: `id=eq.${user.id}`,
        },
        (payload: any) => {
          const remotePrefs = payload?.new?.notification_preferences;
          if (remotePrefs === undefined) return;
          setUser((prev) => {
            if (!prev || prev.id !== payload.new.id) return prev;
            try {
              if (JSON.stringify(prev.notificationPreferences) === JSON.stringify(remotePrefs)) {
                return prev;
              }
            } catch {}
            const next = { ...prev, notificationPreferences: remotePrefs };
            StorageService.setCurrentUser(next).catch(() => {});
            StorageService.addOrUpdateUser(next).catch(() => {});
            return next;
          });
        }
      )
      .subscribe();
    return () => {
      try { supabase.removeChannel(channel); } catch {}
    };
  }, [user?.id]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        checkAndUpdateBoostStatus();
        updateLastActive();
      }
      appStateRef.current = nextState;
    });
    return () => subscription.remove();
  }, [user]);

  const checkAndApplyScheduledChanges = async (user: User): Promise<User> => {
    let updated = { ...user };
    const now = new Date();

    if (user.subscription?.scheduledPlan && user.subscription?.scheduledChangeDate) {
      const changeDate = new Date(user.subscription.scheduledChangeDate);
      if (!isNaN(changeDate.getTime()) && changeDate.getTime() <= now.getTime()) {
        const newExpiresAt = new Date(changeDate.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
        updated = {
          ...updated,
          subscription: {
            plan: user.subscription.scheduledPlan,
            status: 'active',
            expiresAt: newExpiresAt,
            scheduledPlan: undefined,
            scheduledChangeDate: undefined,
          },
        };
        console.log(`[Auth] Applied renter scheduled change to ${updated.subscription?.plan}`);
      }
    }

    if (user.hostSubscription?.scheduledPlan && user.hostSubscription?.scheduledChangeDate) {
      const changeDate = new Date(user.hostSubscription.scheduledChangeDate);
      if (!isNaN(changeDate.getTime()) && changeDate.getTime() <= now.getTime()) {
        updated = {
          ...updated,
          hostSubscription: {
            plan: user.hostSubscription.scheduledPlan,
            status: 'active',
            expiresAt: new Date(changeDate.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
            scheduledPlan: undefined,
            scheduledChangeDate: undefined,
            billingCycle: user.hostSubscription.billingCycle || 'monthly',
            inquiryResponsesUsed: 0,
            lastInquiryResetDate: now.toISOString(),
          },
        };
        console.log(`[Auth] Applied host scheduled change to ${updated.hostSubscription?.plan}`);
      }
    }

    if (updated !== user) {
      await StorageService.setCurrentUser(updated);
      await StorageService.addOrUpdateUser(updated);
    }
    return updated;
  };

  const normalizeCoordinates = (coords: any): { lat: number; lng: number } | undefined => {
    if (!coords) return undefined;
    if (typeof coords.lat === 'number' && typeof coords.lng === 'number') {
      return { lat: coords.lat, lng: coords.lng };
    }
    if (typeof coords.latitude === 'number' && typeof coords.longitude === 'number') {
      return { lat: coords.latitude, lng: coords.longitude };
    }
    return undefined;
  };

  const mapSupabaseToUser = (supabaseUser: any, profile: any, subscription: any): User => {
    return {
      id: supabaseUser.id,
      email: supabaseUser.email,
      name: supabaseUser.full_name || supabaseUser.email?.split('@')[0] || '',
      firstName: supabaseUser.first_name || undefined,
      lastName: supabaseUser.last_name || undefined,
      role: supabaseUser.role || 'renter',
      onboardingStep: supabaseUser.onboarding_step || 'profile',
      profilePicture: pickAvatar(supabaseUser.avatar_url, profile?.photos) || undefined,
      // Own age (Dec 26 2026): users.age is never filled server-side today, so work it out from the own birthday.
      age: displayAgeOf({ age: supabaseUser.age, birthday: supabaseUser.birthday }) ?? undefined,
      birthday: supabaseUser.birthday,
      restrictedReason: supabaseUser.restricted_reason || undefined,
      accountRestricted: supabaseUser.account_restricted === true,
      ...consentFieldsFromRow(supabaseUser),
      zodiacSign: supabaseUser.zodiac_sign,
      subscription: {
        plan: subscription?.plan || 'basic',
        status: subscription?.status || 'active',
        expiresAt: subscription?.current_period_end || undefined,
        billingCycle: subscription?.billing_cycle || 'monthly',
        billingHistory: [],
      },
      hostSubscription: (supabaseUser.role === 'host' || supabaseUser.host_type) ? {
        plan: (subscription?.plan && !(subscription.plan === 'basic' && !subscription?.stripe_subscription_id)) ? subscription.plan : 'free',
        status: subscription?.status || 'active',
        billingCycle: subscription?.billing_cycle || 'monthly',
        inquiryResponsesUsed: 0,
      } : undefined,
      profileData: profile ? {
        bio: supabaseUser.bio,
        budget: profile.budget_max,
        budgetMin: profile.budget_min,
        budgetMax: profile.budget_max,
        lookingFor: profile.looking_for,
        location: supabaseUser.location,
        neighborhood: supabaseUser.neighborhood,
        city: supabaseUser.city,
        state: supabaseUser.state,
        coordinates: normalizeCoordinates(profile.coordinates),
        occupation: supabaseUser.occupation,
        interests: profile.interests,
        gender: supabaseUser.gender,
        photos: profile.photos,
        preferences: {
          sleepSchedule: profile.sleep_schedule,
          cleanliness: profile.cleanliness,
          noiseTolerance: profile.noise_tolerance,
          smoking: profile.smoking,
          pets: profile.pets,
          // Pets (draft 170): separate facts. Private allergy / service-animal flags come with the owner's own row.
          hasPets: profile.has_pets ?? undefined,
          petKinds: profile.pet_kinds ?? undefined,
          petsOkay: profile.pets_okay ?? undefined,
          petAllergy: profile.pet_allergy ?? undefined,
          serviceAnimal: profile.has_service_animal ?? undefined,
          petsNeedsReview: profile.pets_needs_review ?? undefined,
          drinking: profile.drinking,
          guests: profile.guests,
          guestPolicy: profile.guest_policy ?? profile.guests ?? undefined,
          wakeTime: profile.wake_time,
          sleepTime: profile.sleep_time,
          privateBathroom: profile.private_bathroom,
          bathrooms: profile.bathrooms,
        },
        moveInDate: profile.move_in_date,
        preferred_neighborhoods: profile.preferred_neighborhoods || supabaseUser.preferred_neighborhoods || [],
        roomType: profile.room_type,
        leaseDuration: profile.lease_duration,
        profileNote: profile.profile_note || undefined,
        max_roommates: profile.max_roommates ?? undefined,
        instagram_verified: profile.instagram_verified || false,
        instagram_handle: profile.instagram_handle || undefined,
        listing_type_preference: profile.listing_type_preference || supabaseUser.listing_type_preference || 'any',
        apartment_search_type: supabaseUser.apartment_search_type || profile.apartment_search_type || null,
      } : {
        bio: supabaseUser.bio || undefined,
        occupation: supabaseUser.occupation || undefined,
        neighborhood: supabaseUser.neighborhood || 'Williamsburg',
        city: supabaseUser.city || 'New York',
        state: supabaseUser.state || 'NY',
        coordinates: { lat: 40.7081, lng: -73.9571 },
        apartment_search_type: null,
        listing_type_preference: 'any',
      },
      messageCount: 0,
      photos: profile?.photos || [],
      verification: (() => {
        const existing = supabaseUser.verification || {};
        return {
          ...existing,
          government_id: supabaseUser.identity_verified
            ? { verified: true, verifiedAt: supabaseUser.identity_verified_at, provider: 'stripe_identity' }
            : existing?.government_id || { verified: false },
          background_check: supabaseUser.background_check_status
            ? {
                verified: supabaseUser.background_check_status === 'clear',
                status: supabaseUser.background_check_status,
                initiatedAt: supabaseUser.background_check_initiated_at,
              }
            : existing?.background_check,
        };
      })(),
      acceptAgentOffers: supabaseUser.accept_agent_offers ?? false,
      privacySettings: supabaseUser.privacy_settings || undefined,
      notificationPreferences: supabaseUser.notification_preferences || undefined,
      hostType: supabaseUser.host_type || undefined,
      companyName: supabaseUser.company_name || undefined,
      licenseNumber: supabaseUser.license_number || undefined,
      licenseState: supabaseUser.license_state || undefined,
      licenseDocumentUrl: supabaseUser.license_document_url || undefined,
      licenseVerified: supabaseUser.license_verified || false,
      licenseVerifiedAt: supabaseUser.license_verified_at || undefined,
      licenseVerificationStatus: supabaseUser.license_verification_status || 'unverified',
      agencyName: supabaseUser.agency_name || undefined,
      unitsManaged: supabaseUser.units_managed || undefined,
      verifiedBusiness: supabaseUser.verified_business || false,
      avgResponseHours: supabaseUser.avg_response_hours || undefined,
      hostTypeLockedAt: supabaseUser.host_type_locked_at || undefined,
      hostTypeChangeRequested: supabaseUser.host_type_change_requested || false,
      activeMode: initialActiveMode(supabaseUser.role, profile?.active_mode),
      hasCompletedHostOnboarding: profile?.has_completed_host_onboarding || false,
      agentPlan: supabaseUser.agent_plan || 'pay_per_use',
      freeMessageUnlockUsed: supabaseUser.free_message_unlock_used || false,
      freeMessageUnlockConversationId: supabaseUser.free_message_unlock_conversation_id || undefined,
      freeMessageUnlockUsedAt: supabaseUser.free_message_unlock_used_at || undefined,
      typeOnboardingComplete: supabaseUser.type_onboarding_complete || false,
      preferred_neighborhoods: supabaseUser.preferred_neighborhoods || [],
      preferredBedrooms: supabaseUser.preferred_bedrooms ?? null,
      amenityPreferences: supabaseUser.amenity_preferences || [],
      niceToHaveAmenities: supabaseUser.nice_to_have_amenities || [],
      moveInTimeline: supabaseUser.move_in_timeline || undefined,
      zip_code: profile?.zip_code || supabaseUser.zip_code || undefined,
      ideal_roommate_text: profile?.ideal_roommate_text || undefined,
      pi_parsed_preferences: profile?.pi_parsed_preferences || undefined,
      desired_roommate_count: profile?.desired_roommate_count ?? undefined,
      desired_bedroom_count: profile?.desired_bedroom_count ?? undefined,
      household_gender_preference: profile?.household_gender_preference || undefined,
      gender_filter_opt_in: profile?.gender_filter_opt_in === true,
      pi_auto_match_enabled: profile?.pi_auto_match_enabled ?? undefined,
      pi_last_match_attempt: profile?.pi_last_match_attempt || undefined,
      createdAt: supabaseUser.created_at || undefined,
      responseRate: supabaseUser.response_rate ?? undefined,
      emailVerified: false,
    };
  };

  const loadUserFromSupabase = useCallback(async (session: Session | null, epoch: number = authEpochRef.current, opts?: { force?: boolean }) => {
    const uid = session?.user?.id;
    if (uid) {
      const existing = inFlightAuthLoadsRef.current.get(uid);
      if (existing) return existing;
      if (opts?.force === false && shouldSkipAuthLoad(lastAuthLoadAtRef.current.get(uid), AUTH_LOAD_COOLDOWN_MS)) {
        return;
      }
    }
    const run = async () => {
    const signedOutSince = () => epoch !== authEpochRef.current;
    try {
      if (!session?.user) {
        setUser(null);
        setIsLoading(false);
        return;
      }

      let [userResult, profileResult, subscriptionResult] = await Promise.all([
        fetchMyUserRow(),
        fetchMyProfileRow(),
        supabase.from('subscriptions').select(SUBSCRIPTION_READ_COLUMNS).eq('user_id', session.user.id).maybeSingle(),
      ]);

      let userData = userResult.data;

      // A failed READ is not a missing row. Before this fix a timeout or 5xx here fell into the "create the row" branch,
      // the insert hit the existing row, and setUser(null) silently signed the person out (e.g. right after a profile save,
      // which fires USER_UPDATED / TOKEN_REFRESHED). Keep the session and the current user, and say so.
      if (!userData && userResult.error) {
        console.warn('[Auth] Could not read the account row; keeping the current session:', userResult.error?.message || userResult.error);
        if (userRef.current?.id === session.user.id) {
          showUserNotice(ACCOUNT_LOAD_FAILED_TEXT);
          setIsLoading(false);
          return;
        }
        throw userResult.error;
      }

      const wasJustCreated = !userData;
      if (!userData) {
        const meta = session.user.user_metadata || {};
        const emailGuess = (session.user.email || '').split('@')[0] || 'user';
        const nameFromMeta = meta.full_name || meta.name || [meta.first_name, meta.last_name].filter(Boolean).join(' ').trim();
        const fullName = (nameFromMeta || emailGuess).trim();
        const [firstName, ...rest] = fullName.split(' ');
        const lastName = rest.join(' ');
        const insertPayload: Record<string, any> = {
          id: session.user.id,
          email: session.user.email,
          first_name: firstName || emailGuess,
          last_name: lastName || '',
          full_name: fullName,
          onboarding_step: requirePersistedOnboardingStep('profile'),
          avatar_url: meta.avatar_url || meta.picture || null,
          last_active_at: new Date().toISOString(),
        };
        const { data: created, error: createErr } = await supabase
          .from('users')
          .insert(insertPayload)
          .select('id')
          .single();
        if (createErr) {
          // 23505 = the row exists after all (a race with the sign-up trigger): read it again instead of signing out.
          const retry = createErr.code === '23505' ? await fetchMyUserRow() : null;
          if (retry?.data) {
            userData = retry.data;
          } else if (isDeletedAuthUserInsertError(createErr)) {
            // QA Pass 14 Bug #7: stale JWT whose auth.users row no longer exists (23503 users_id_fkey).
            // Stop retrying and sign out once so the user lands cleanly on login.
            if (!staleUserSignOutRef.current) {
              staleUserSignOutRef.current = true;
              console.warn('[Auth] Stale session for deleted auth user (23503); signing out once.');
              beginSignOut();
              try {
                await forceLocalSignOut(supabase.auth);
                await StorageService.logoutAndReset().catch(() => {});
                setUser(null);
              } finally {
                endSignOut();
              }
              showUserNotice('Your account is no longer active. Please sign in again.');
            }
            setIsLoading(false);
            return;
          } else {
            console.error('[Auth] Failed to create public.users row for OAuth user:', createErr);
            if (userRef.current?.id === session.user.id) {
              showUserNotice(ACCOUNT_LOAD_FAILED_TEXT);
            } else {
              showUserNotice("We couldn't finish setting up your account. Please try signing in again.");
              setUser(null);
            }
            setIsLoading(false);
            return;
          }
        } else {
          userData = (await fetchMyUserRow()).data ?? (created as any);
        }
        console.log('[Auth] Created public.users row for new OAuth user:', userData?.id);
      }

      // First sign-in with Google / Apple / Facebook: the auth trigger created public.users with only
      // the e-mail (and a blank name unless the provider sent full_name). Fill in the display name and
      // photo from the provider's metadata, and create the starter profile row that e-mail sign-up
      // creates in register(), so the later profile/onboarding updates have a row to write to.
      const signInProvider = (session.user.app_metadata as any)?.provider;
      if (signInProvider && signInProvider !== 'email' && userData) {
        try {
          const meta = session.user.user_metadata || {};
          const nm = nameFromMetadata(meta);
          const patch: Record<string, any> = {};
          if (nm && !userData.full_name) patch.full_name = nm.fullName;
          if (nm && !userData.first_name) { patch.first_name = nm.firstName; patch.last_name = nm.lastName; }
          const photo = meta.avatar_url || meta.picture;
          if (photo && !userData.avatar_url) patch.avatar_url = photo;
          if (Object.keys(patch).length > 0) {
            const { error: patchErr } = await supabase.from('users').update(patch).eq('id', session.user.id);
            if (patchErr) console.warn('[Auth] Could not fill name/photo from social provider:', patchErr.message);
            else Object.assign(userData, patch);
          }
          const hadProfileBefore = !!profileResult.data;
          if (!profileResult.data) {
            const { error: profErr } = await upsertStarterProfile(session.user.id);
            if (profErr) console.warn('[Auth] Could not create starter profile for social sign-in:', profErr.message);
            else profileResult = await fetchMyProfileRow();
          }
          const pendingSocial = await consumePendingSocialSignup();
          if (pendingSocial && isNewSocialAccount({ userData, sessionUser: session.user, hadProfileBefore, wasJustCreated })) {
            if (pendingSocial.role === 'host') {
              const { applySocialHostSignup } = await import('../services/socialHostSignupService');
              await applySocialHostSignup(session.user.id, userData);
            } else if (pendingSocial.role === 'renter' && pendingSocial.renterIntent) {
              const { saveSignupChoices } = await import('../services/signupPhotoService');
              const choiceErr = await saveSignupChoices(session.user.id, {
                accountType: 'renter',
                renterIntent: pendingSocial.renterIntent,
                renterListingPref: pendingSocial.renterListingPref ?? null,
              });
              if (choiceErr) console.warn('[Auth] Could not save social renter intent:', choiceErr);
              userData.apartment_search_type = pendingSocial.renterIntent;
              if (pendingSocial.renterListingPref) userData.listing_type_preference = pendingSocial.renterListingPref;
              if (typeof pendingSocial.renterBedrooms === 'number' && pendingSocial.renterBedrooms >= 1) {
                try {
                  await supabase.from('profiles').update({ desired_bedrooms: pendingSocial.renterBedrooms }).eq('user_id', session.user.id);
                } catch { /* best-effort */ }
              }
              profileResult = await fetchMyProfileRow();
            }
          }
        } catch (e) {
          console.warn('[Auth] Social first-sign-in setup failed:', e);
        }
      }

      const profileData = profileResult.data;
      const subscriptionData = subscriptionResult.data;

      if (userData.onboarding_step === 'abandoned') {
        await supabase.from('users').update({ onboarding_step: requirePersistedOnboardingStep('profile') }).eq('id', session.user.id);
        userData.onboarding_step = 'profile';
      }

      const authMeta = session.user.user_metadata || {};
      if (!userData.host_type && authMeta.host_type) {
        userData.host_type = authMeta.host_type;
        try {
          const patch: Record<string, any> = {};
          if (authMeta.company_name) patch.company_name = authMeta.company_name;
          if (authMeta.first_name) patch.first_name = authMeta.first_name;
          if (authMeta.last_name) patch.last_name = authMeta.last_name;
          if (userData.onboarding_step === 'hostType') {
            patch.onboarding_step = requirePersistedOnboardingStep('plan');
            userData.onboarding_step = 'plan';
          }
          const { setMyHostSetup } = await import('../services/accountSetupService');
          await setMyHostSetup({ hostType: authMeta.host_type });
          if (Object.keys(patch).length > 0) await supabase.from('users').update(patch).eq('id', session.user.id);
        } catch (e) {
          console.warn('[Auth] Failed to patch host_type from auth metadata:', e);
        }
      }

      let mappedUser = mapSupabaseToUser(userData, profileData, subscriptionData);
      mappedUser = await checkAndApplyScheduledChanges(mappedUser);
      mappedUser.lastActiveAt = new Date();
      mappedUser.emailVerified = !!session.user.email_confirmed_at;

      // Renters at onboarding_step 'profile' are NOT marked complete here any more: the navigator sends them to the profile
      // questionnaire (utils/onboardingGate.needsProfileQuestionnaire) and completeOnboardingStep('complete') runs when they finish.
      // Users already at 'complete' are untouched. Any user with no birthday gets the one-time birthday step (needsBirthday).

      if (userData.is_deleted) {
        const deletedAt = userData.deleted_at ? new Date(userData.deleted_at) : null;
        const RECOVERY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
        const isWithinRecoveryWindow = !deletedAt || (Date.now() - deletedAt.getTime() < RECOVERY_WINDOW_MS);

        if (isWithinRecoveryWindow) {
          mappedUser.isDeleted = false;
          mappedUser.deletedAt = undefined;
          try {
            await invokeEdge('delete-account', { action: 'recover' });
          } catch (e) {
            console.warn('[Auth] Could not restore the deleted account on sign-in:', e);
          }
          console.log('[Auth] Recovered previously deleted account (within 30-day window)');
        } else {
          console.log('[Auth] Account deletion is past 30-day recovery window — cannot recover');
          beginSignOut();
          try {
            await forceLocalSignOut(supabase.auth);
            await StorageService.logoutAndReset().catch(() => {});
            setUser(null);
          } finally {
            endSignOut();
          }
          setIsLoading(false);
          return;
        }
      } else if (shouldRunThrottled(`last_active:${session.user.id}`, ACTIVITY_WRITE_THROTTLE_MS)) {
        Promise.resolve(supabase.from('users').update({ last_active_at: new Date().toISOString() }).eq('id', session.user.id)).catch(createErrorHandler('AuthContext', 'updateLastActiveAt'));
      }

      const savedMode = await AsyncStorage.getItem(`@rhome/active_mode:${mappedUser.id}`);
      const localUser = await StorageService.getCurrentUser();

      console.log('[Auth] Merge check — mappedUser.id:', mappedUser.id, 'localUser?.id:', localUser?.id, 'savedMode:', savedMode);
      console.log('[Auth] Merge check — mapped role:', mappedUser.role, 'local role:', localUser?.role, 'local hostType:', localUser?.hostType, 'local hostOnboarding:', localUser?.hasCompletedHostOnboarding);

      if (savedMode === 'host' || savedMode === 'renter') {
        mappedUser.activeMode = savedMode as 'renter' | 'host';
      }

      if (localUser?.id === mappedUser.id) {
        if (localUser.activeMode && !savedMode) {
          mappedUser.activeMode = localUser.activeMode;
        }
        if (localUser.role && localUser.role !== 'renter') {
          mappedUser.role = localUser.role;
          console.log('[Auth] Restored role from local:', localUser.role);
        }
        if (localUser.hasCompletedHostOnboarding) {
          mappedUser.hasCompletedHostOnboarding = true;
          console.log('[Auth] Restored hasCompletedHostOnboarding from local');
        }
        if (localUser.hostType) {
          mappedUser.hostType = localUser.hostType;
          console.log('[Auth] Restored hostType from local:', localUser.hostType);
        }
        if (localUser.hostTypeLockedAt && !mappedUser.hostTypeLockedAt) {
          mappedUser.hostTypeLockedAt = localUser.hostTypeLockedAt;
        }
        if (!mappedUser.notificationPreferences && localUser.notificationPreferences) {
          mappedUser.notificationPreferences = localUser.notificationPreferences;
        }

        if (savedMode === 'host' && mappedUser.role === 'renter' && !mappedUser.hostType) {
          try {
            const backupRaw = await AsyncStorage.getItem(`@rhome/host_backup:${mappedUser.id}`);
            if (backupRaw) {
              const backup = JSON.parse(backupRaw);
              console.log('[Auth] Detected host data corruption — restoring from backup:', backup);
              if (backup.role) mappedUser.role = backup.role;
              if (backup.hostType) mappedUser.hostType = backup.hostType;
              if (backup.hasCompletedHostOnboarding) mappedUser.hasCompletedHostOnboarding = true;
              if (backup.hostTypeLockedAt) mappedUser.hostTypeLockedAt = backup.hostTypeLockedAt;
              if (backup.activeMode) mappedUser.activeMode = backup.activeMode;
            }
          } catch (e) {
            console.warn('[Auth] Failed to read host backup:', e);
          }
        }

        const supabasePlan = mappedUser.hostSubscription?.plan;
        const supabaseBase = (supabasePlan || '').replace(/^(agent_|company_)/, '');
        const needsRestore = !supabaseBase || supabaseBase === 'free' || supabaseBase === 'basic' || supabaseBase === 'pay_per_use';

        if (needsRestore) {
          let restoredFromLocal = false;
          if (localUser.hostSubscription && localUser.hostSubscription.plan && localUser.hostSubscription.plan !== 'free') {
            const localBase = (localUser.hostSubscription.plan || '').replace(/^(agent_|company_)/, '');
            if (localBase && localBase !== 'free' && localBase !== 'basic' && localBase !== 'pay_per_use') {
              mappedUser = {
                ...mappedUser,
                hostSubscription: localUser.hostSubscription,
                agentPlan: localUser.agentPlan || mappedUser.agentPlan,
              };
              if ('companyPlan' in localUser && localUser.companyPlan) {
                (mappedUser as User & { companyPlan?: string }).companyPlan = localUser.companyPlan as string;
              }
              console.log(`[Auth] Restored host plan from local user: ${localUser.hostSubscription.plan}`);
              restoredFromLocal = true;
            }
          }

          if (!restoredFromLocal && mappedUser.hostType) {
            try {
              const savedHostSub = await StorageService.getHostSubscription(mappedUser.id);
              if (savedHostSub && savedHostSub.plan) {
                const savedBase = (savedHostSub.plan || '').replace(/^(agent_|company_)/, '');
                if (savedBase && savedBase !== 'free' && savedBase !== 'basic' && savedBase !== 'pay_per_use') {
                  mappedUser = {
                    ...mappedUser,
                    hostSubscription: { ...mappedUser.hostSubscription, ...savedHostSub },
                    agentPlan: mappedUser.hostType === 'agent' ? savedHostSub.plan : mappedUser.agentPlan,
                  };
                  if (mappedUser.hostType === 'company') {
                    (mappedUser as User & { companyPlan?: string }).companyPlan = savedBase;
                  }
                  console.log(`[Auth] Restored host plan from HOST_SUBSCRIPTIONS: ${savedHostSub.plan}`);
                }
              }
            } catch (e) { console.warn('[Auth] Failed to restore host subscription:', e); }
          }
        }
      } else if (localUser && localUser.id !== mappedUser.id) {
        console.warn('[Auth] Merge skipped — localUser.id mismatch:', localUser.id, 'vs', mappedUser.id);
      }

      if (mappedUser.profileData) {
        const intentOverrides: Record<string, string> = {};

        if (localUser?.id === mappedUser.id && localUser?.profileData) {
          if (!mappedUser.profileData.apartment_search_type && localUser.profileData.apartment_search_type) {
            intentOverrides.apartment_search_type = localUser.profileData.apartment_search_type;
          }
          if (!mappedUser.profileData.listing_type_preference && localUser.profileData.listing_type_preference) {
            intentOverrides.listing_type_preference = localUser.profileData.listing_type_preference;
          }
        }

        if (!intentOverrides.apartment_search_type) {
          try {
            const savedIntent = await AsyncStorage.getItem('@rhome/renter_intent');
            if (savedIntent) {
              const parsed = JSON.parse(savedIntent);
              if (!mappedUser.profileData.apartment_search_type && parsed.apartment_search_type) {
                intentOverrides.apartment_search_type = parsed.apartment_search_type;
              }
              if (!mappedUser.profileData.listing_type_preference && parsed.listing_type_preference) {
                intentOverrides.listing_type_preference = parsed.listing_type_preference;
              }
            }
          } catch (e) { console.warn('[Auth] Failed to parse renter intent:', e); }
        }

        if (Object.keys(intentOverrides).length > 0) {
          mappedUser = {
            ...mappedUser,
            profileData: { ...mappedUser.profileData, ...intentOverrides },
          };

          if (session?.user?.id) {
            Promise.allSettled([
              supabase.from('users').update(intentOverrides).eq('id', session.user.id),
              supabase.from('profiles').update(intentOverrides).eq('user_id', session.user.id),
            ]).then((results) => {
              const usersOk = results[0].status === 'fulfilled' && !results[0].value.error;
              const profilesOk = results[1].status === 'fulfilled' && !results[1].value.error;
              if (!usersOk && !profilesOk) {
                console.warn('[Auth] Failed to sync intent overrides to both tables');
              } else {
                console.log('[Auth] Synced intent overrides:', { usersOk, profilesOk, keys: Object.keys(intentOverrides) });
              }
            });
          }
        }
      }

      if (mappedUser.role === 'host' && !mappedUser.hostType) {
        mappedUser.hostType = 'individual';
        console.log('[Auth] loadUserFromSupabase — defaulted null hostType to individual');
      }

      console.log('[Auth] Final merged user — role:', mappedUser.role, 'hostType:', mappedUser.hostType, 'activeMode:', mappedUser.activeMode, 'hostOnboarding:', mappedUser.hasCompletedHostOnboarding);

      // The person signed out while this load was running: do not sign them back in or re-cache the user.
      if (signedOutSince()) return;
      setUser(mappedUser);

      // Age for other roommate-side viewers (Dec 26 2026): keep the signed-in user's own public users.age in step with
      // their private birthday, so renter cards and eligible live-in host cards can show it. Own row only; best effort.
      try {
        const syncAge = ownAgeSyncValue({ role: userData?.role, host_type: userData?.host_type, birthday: userData?.birthday, age: userData?.age });
        if (syncAge !== null && userData?.id) {
          void supabase.from('users').update({ age: syncAge }).eq('id', userData.id).then(({ error }) => {
            if (error) console.warn('[Auth] own age sync skipped:', error.message);
          });
        }
      } catch { /* never block sign-in on the age sync */ }

      StorageService.setCurrentUser(mappedUser).catch(createErrorHandler('AuthContext', 'setCurrentUser'));
      StorageService.addOrUpdateUser(mappedUser).catch(createErrorHandler('AuthContext', 'addOrUpdateUser'));

      rcIdentifyUser(mappedUser.id).catch(createErrorHandler('AuthContext', 'rcIdentifyUser'));

      StorageService.seedUserSpecificMockData(mappedUser.id, mappedUser.name, mappedUser.role, mappedUser.hostType).catch(createErrorHandler('AuthContext', 'seedUserSpecificMockData'));
    } catch (error) {
      if (isInvalidAuthError(error)) {
        console.warn('[Auth] Session rejected (401/42501/expired); clearing local session.');
        await clearStaleSession();
        return;
      }
      console.error('Error loading user from Supabase:', error);
      // Signed in already and this was only a refresh (e.g. after saving the profile): keep the person signed in as they are.
      if (signedOutSince()) return;
      if (session?.user?.id && userRef.current?.id === session.user.id) {
        showUserNotice(ACCOUNT_LOAD_FAILED_TEXT);
        setIsLoading(false);
        return;
      }
      try {
        await StorageService.initializeWithMockData();
        const fallbackUser = await StorageService.getCurrentUser();
        if (fallbackUser) {
          StorageService.seedUserSpecificMockData(fallbackUser.id, fallbackUser.name, fallbackUser.role, fallbackUser.hostType).catch(createErrorHandler('AuthContext', 'seedUserSpecificMockData'));
          if (fallbackUser.hostType === 'agent' && !fallbackUser.licenseNumber) {
            fallbackUser.licenseNumber = 'NY-10987654';
            fallbackUser.agencyName = 'Premier Realty Group';
            fallbackUser.licenseState = 'NY';
            await StorageService.setCurrentUser(fallbackUser);
          }

          if (fallbackUser.profileData && !fallbackUser.profileData.apartment_search_type) {
            try {
              const savedIntent = await AsyncStorage.getItem('@rhome/renter_intent');
              if (savedIntent) {
                const parsed = JSON.parse(savedIntent);
                if (parsed.apartment_search_type) {
                  fallbackUser.profileData = {
                    ...fallbackUser.profileData,
                    apartment_search_type: parsed.apartment_search_type,
                    listing_type_preference: parsed.listing_type_preference || fallbackUser.profileData.listing_type_preference,
                  };
                  await StorageService.setCurrentUser(fallbackUser);
                }
              }
            } catch (_) {}
          }

          fallbackUser.emailVerified = true;
          if (signedOutSince()) return;
          setUser(fallbackUser);
        }
      } catch {
        console.error('Fallback to local storage also failed');
      }
    } finally {
      setIsLoading(false);
    }
    };
    const promise = run().finally(() => {
      if (uid) {
        lastAuthLoadAtRef.current.set(uid, Date.now());
        if (inFlightAuthLoadsRef.current.get(uid) === promise) {
          inFlightAuthLoadsRef.current.delete(uid);
        }
      }
    });
    if (uid) inFlightAuthLoadsRef.current.set(uid, promise);
    return promise;
  }, []);

  const loadUserFromStorage = async (opts?: { expectedUserId?: string; deferLoading?: boolean; epoch?: number }): Promise<boolean> => {
    const epoch = opts?.epoch ?? authEpochRef.current;
    const [, currentUser] = await Promise.all([
      StorageService.initializeWithMockData(),
      StorageService.getCurrentUser(),
    ]);
    if (opts?.expectedUserId && currentUser?.id !== opts.expectedUserId) {
      if (!opts.deferLoading) setIsLoading(false);
      return false;
    }
    if (currentUser?.id) {
      console.log('[Auth] loadUserFromStorage — id:', currentUser.id, 'role:', currentUser.role, 'hostType:', currentUser.hostType, 'activeMode:', currentUser.activeMode, 'hostOnboarding:', currentUser.hasCompletedHostOnboarding);
      const savedMode = await AsyncStorage.getItem(`@rhome/active_mode:${currentUser.id}`);
      if (savedMode === 'host' || savedMode === 'renter') {
        currentUser.activeMode = savedMode as 'renter' | 'host';
      }

      if (savedMode === 'host' && currentUser.role === 'renter' && !currentUser.hostType) {
        try {
          const backupRaw = await AsyncStorage.getItem(`@rhome/host_backup:${currentUser.id}`);
          if (backupRaw) {
            const backup = JSON.parse(backupRaw);
            console.log('[Auth] loadUserFromStorage — restoring host data from backup:', backup);
            if (backup.role) currentUser.role = backup.role;
            if (backup.hostType) currentUser.hostType = backup.hostType;
            if (backup.hasCompletedHostOnboarding) currentUser.hasCompletedHostOnboarding = true;
            if (backup.hostTypeLockedAt) currentUser.hostTypeLockedAt = backup.hostTypeLockedAt;
            if (backup.activeMode) currentUser.activeMode = backup.activeMode;
            await StorageService.setCurrentUser(currentUser);
          }
        } catch (e) {
          console.warn('[Auth] Failed to restore host backup in storage load:', e);
        }
      }

      if (currentUser.role === 'host' && !currentUser.hostType) {
        currentUser.hostType = 'individual';
        await StorageService.setCurrentUser(currentUser);
        console.log('[Auth] loadUserFromStorage — defaulted null hostType to individual');
      }
    }
    if (currentUser && currentUser.profileData && !currentUser.profileData.apartment_search_type) {
      try {
        const savedIntentRaw = await AsyncStorage.getItem('@rhome/renter_intent');
        if (savedIntentRaw) {
          const parsed = JSON.parse(savedIntentRaw);
          if (parsed.apartment_search_type) {
            currentUser.profileData.apartment_search_type = parsed.apartment_search_type;
          }
          if (parsed.listing_type_preference) {
            currentUser.profileData.listing_type_preference = parsed.listing_type_preference;
          }
        }
      } catch (e) { console.warn('[Auth] Failed to restore renter intent:', e); }
    }
    if (currentUser?.profileData?.apartment_search_type) {
      await StorageService.setCurrentUser(currentUser);
    }
    if (currentUser) {
      if (currentUser.hostType && currentUser.id) {
        try {
          const savedHostSub = await StorageService.getHostSubscription(currentUser.id);
          if (savedHostSub && savedHostSub.plan && savedHostSub.plan !== 'free') {
            const currentPlan = currentUser.hostSubscription?.plan || '';
            const currentBase = currentPlan.replace(/^(agent_|company_)/, '');
            const savedBase = (savedHostSub.plan || '').replace(/^(agent_|company_)/, '');
            if (!currentBase || currentBase === 'free' || currentBase === 'basic' || currentBase === 'pay_per_use') {
              currentUser.hostSubscription = { ...currentUser.hostSubscription, ...savedHostSub };
              if (currentUser.hostType === 'agent') {
                currentUser.agentPlan = savedBase || currentUser.agentPlan;
              }
              if (currentUser.hostType === 'company') {
                (currentUser as User & { companyPlan?: string }).companyPlan = savedBase || (currentUser as User & { companyPlan?: string }).companyPlan;
              }
              await StorageService.setCurrentUser(currentUser);
              console.log(`[Auth] Restored host plan from HOST_SUBSCRIPTIONS: ${savedHostSub.plan}`);
            }
          }
        } catch (e) { console.warn('[Auth] Failed to restore host subscription on focus:', e); }
      }
      if (currentUser.hostType === 'company' && !currentUser.companyName) {
        currentUser.companyName = currentUser.name || 'Company';
        await StorageService.setCurrentUser(currentUser);
      }
      if (currentUser.messageCount === undefined) {
        currentUser.messageCount = 0;
      }
      if (currentUser.subscription) {
        currentUser.subscription = {
          ...currentUser.subscription,
          expiresAt: currentUser.subscription.expiresAt
            ? new Date(currentUser.subscription.expiresAt)
            : undefined,
          scheduledChangeDate: currentUser.subscription.scheduledChangeDate
            ? new Date(currentUser.subscription.scheduledChangeDate)
            : undefined,
        };
      }
      if (currentUser.boostData) {
        currentUser.boostData = {
          ...currentUser.boostData,
          lastBoostDate: currentUser.boostData.lastBoostDate
            ? new Date(currentUser.boostData.lastBoostDate)
            : undefined,
          boostExpiresAt: currentUser.boostData.boostExpiresAt
            ? String(currentUser.boostData.boostExpiresAt)
            : undefined,
        };
      }
      if (currentUser.emailVerified === undefined) {
        currentUser.emailVerified = true;
      }
      const resetUser = await resetDailyMessagesIfNeeded(currentUser);
      if (epoch !== authEpochRef.current) return false; // signed out while the cached user was loading
      StorageService.seedUserSpecificMockData(resetUser.id, resetUser.name, resetUser.role, resetUser.hostType).catch(createErrorHandler('AuthContext', 'seedUserSpecificMockData'));
      setUser(resetUser);
      setIsLoading(false);
      return true;
    }
    if (!opts?.deferLoading) setIsLoading(false);
    return false;
  };

  const clearStaleSession = async () => {
    // qa17 Bug B: supabase-js keeps an invalid stored session when its own /logout call fails (network, 5xx, 429).
    // Pass13: preserve pending PKCE '-code-verifier' during signed-out startup cleanup so email confirmation
    // and password reset links keep working across page loads / refreshes / Back-to-login navigation.
    try { await forceLocalSignOut(supabase.auth, { remoteScope: null, preserveCodeVerifier: true }); } catch { /* ignore */ }
    try { await StorageService.logoutAndReset(); } catch { /* ignore */ }
    clearSentryUser();
    setUser(null);
    setIsLoading(false);
  };

  const loadUser = async (epoch: number = authEpochRef.current) => {
    try {
      if (isSupabaseConfigured) {
        // Pass13 Bug #5: right after account deletion reloads /login with the 30-day restore banner, never hydrate a
        // stale/revoked JWT that survived or re-persisted in localStorage (PostgREST accepts revoked JWTs until exp).
        if (Platform.OS === 'web' && peekAccountDeletedNotice()) {
          consumeInitialPasswordRecovery();
          setPasswordRecoveryActive(false);
          setPasswordRecoveryMode(false);
          await forceLocalSignOut(supabase.auth, { remoteScope: null });
          extendRepersistGuard(undefined, 15000);
          await StorageService.logoutAndReset().catch(() => {});
          clearSentryUser();
          setUser(null);
          setIsLoading(false);
          return;
        }
        const sessionResult: any = await supabase.auth.getSession();
        const session = sessionResult?.data?.session ?? null;
        const sessionErr = sessionResult?.error ?? null;
        // Email links complete sign-in or recovery during the initial load, often before the listener acts.
        if (Platform.OS === 'web' && session) clearPendingAuthEmails();
        if (sessionErr && isInvalidAuthError(sessionErr)) {
          console.warn('[Auth] Clearing stale session after refresh error:', sessionErr?.message || sessionErr);
          consumeInitialPasswordRecovery();
          setPasswordRecoveryActive(false);
          setPasswordRecoveryMode(false);
          await clearStaleSession();
          return;
        }
        if (!session) {
          // Invalid/missing recovery verifier must NOT enter passwordRecoveryMode with no session.
          consumeInitialPasswordRecovery();
          setPasswordRecoveryActive(false);
          setPasswordRecoveryMode(false);
          // No valid Supabase session: clear any stale cached user so protected routes redirect cleanly instead of firing 401s.
          await clearStaleSession();
          if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
            const unconsumed = parseUnconsumedAuthCallback(window.location);
            if (unconsumed.kind === 'confirmed_cross_device') setVerificationPendingEmail('');
            if (unconsumed.kind === 'recovery_invalid') setResetSentEmail('');
            if (unconsumed.kind === 'confirmed_cross_device' || unconsumed.kind === 'callback_error') {
              try {
                const cleanUrl = stripAuthCallbackParams(window.location.href);
                window.history.replaceState(null, '', cleanUrl);
              } catch { /* ignore */ }
              if (unconsumed.message) {
                storeAuthLoginNotice({ message: unconsumed.message, tone: unconsumed.tone || 'info' });
              }
              try { window.history.replaceState(null, '', '/login'); } catch { /* ignore */ }
              const navigateToLogin = () => {
                try {
                  if (navigationRef.isReady()) {
                    navigationRef.navigate('Login' as never);
                  }
                } catch { /* ignore */ }
              };
              navigateToLogin();
              setTimeout(navigateToLogin, 50);
            } else if (unconsumed.kind === 'recovery_invalid') {
              try {
                const cleanUrl = stripAuthCallbackParams(window.location.href);
                window.history.replaceState(null, '', cleanUrl);
              } catch { /* ignore */ }
            }
          }
          return;
        }
        // Pass13 Bug #4: @supabase/auth-js@2.99.0 PKCE _getSessionFromURL() discards redirectType so
        // PASSWORD_RECOVERY never fires. Use the pre-init snapshot (or persisted sessionStorage flag)
        // so recovery sessions stay on the Set New Password screen instead of routing to ConsentGate.
        const initialRecovery = consumeInitialPasswordRecovery();
        if (initialRecovery || isPasswordRecoveryActive()) {
          setPasswordRecoveryActive(true);
          setPasswordRecoveryMode(true);
        }
        const hasCachedUser = await loadUserFromStorage({ expectedUserId: session.user.id, deferLoading: true, epoch });
        if (!hasCachedUser) {
          // Wait for remote user/profile hydration before dropping isLoading so cold-loaded deep links
          // don't mount the signed-out navigator and then lose their target route on swap.
          await loadUserFromSupabase(session, epoch);
          // Also claim any pending referral code after a fresh email-confirmation / PKCE sign-in.
          import('../services/profileBoostGrantsService').then(({ claimPendingReferralBoost }) => claimPendingReferralBoost()).catch(() => {});
        } else {
          loadUserFromSupabase(session, epoch).catch((err) => {
            console.warn('[Auth] Background Supabase sync failed:', err);
          });
        }
        return;
      }
      await loadUserFromStorage({ epoch });
    } catch (error) {
      if (isInvalidAuthError(error)) {
        await clearStaleSession();
        return;
      }
      console.error('Error loading user:', error);
      await loadUserFromStorage({ epoch });
    }
  };

  const login = async (email: string, password: string) => {
    clearAccountDeletedNotice();
    const sanitizedEmail = email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: sanitizedEmail,
      password,
    });

    if (error) {
      throw new Error(formatAuthErrorMessage(error, SIGNIN_BUSY_MESSAGE));
    }

    if (data.session) {
      await loadUserFromSupabase(data.session, authEpochRef.current, { force: true });
      if (data.session.user?.id) {
        setSentryUser(data.session.user.id);
      }
    }
  };

  const checkWeeklySummary = async (loginUser: User): Promise<User | null> => {
    const lastSummary = (loginUser as User & { lastAISummaryDate?: string }).lastAISummaryDate;
    const now = new Date();
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);

    if (!lastSummary || new Date(lastSummary) <= weekAgo) {
      const likesCount = Math.floor(Math.random() * 12) + 3;
      const responseRate = Math.floor(Math.random() * 25) + 65;
      await StorageService.addNotification({
        id: `notif-ai-weekly-${Date.now()}`,
        userId: loginUser.id,
        type: 'system',
        title: 'Your Rhome Weekly',
        body: `${likesCount} new likes, ${responseRate}% response rate. Tap to see your AI insights.`,
        isRead: false,
        createdAt: now,
        data: {},
      });
      const updatedUser = { ...loginUser, lastAISummaryDate: now.toISOString() };
      await StorageService.setCurrentUser(updatedUser);
      await StorageService.addOrUpdateUser(updatedUser);
      return updatedUser;
    }
    return null;
  };

  const register = async (email: string, password: string, name: string, role: UserRole, hostType?: 'individual' | 'agent' | 'company' | null, companyName?: string, firstName?: string, lastName?: string, birthday?: string): Promise<{ needsEmailConfirmation: boolean; email: string }> => {
    const sanitizedEmail = email.trim().toLowerCase();
    const emailRedirectTo = getWebEmailRedirectUrl('/');
    const { data, error } = await supabase.auth.signUp({
      email: sanitizedEmail,
      password,
      options: {
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
        data: {
          full_name: name,
          first_name: firstName ?? null,
          last_name: lastName ?? null,
          role,
          host_type: hostType ?? null,
          company_name: companyName ?? null,
          birthday: birthday ?? null,
          city: 'New York',
          state: 'NY',
          neighborhood: 'Williamsburg',
        },
      },
    });

    const accountAlreadyExists =
      (error && (error.code === 'user_already_exists' || error.code === 'email_exists' || error.message.toLowerCase().includes('already registered') || error.message.toLowerCase().includes('already exists'))) ||
      (data?.user && data.user.identities && data.user.identities.length === 0);

    if (accountAlreadyExists) {
      throw createExistingSignupError();
    }

    if (error) {
      throw new Error(formatAuthErrorMessage(error, SIGNUP_BUSY_MESSAGE));
    }

    if (!data.user) {
      throw new Error('Sign up failed. Please try again.');
    }

    // Pass13 Bug #1: when Confirm email is ON, signUp() returns { user, session: null }.
    // Do NOT run authenticated DB/RPC mutations or set a local user (which fired 401s and triggered BirthdayGate).
    // Keep pending_referral_code intact so first real sign-in claims it; metadata rides in auth options.data for the DB trigger.
    if (!data.session) {
      return { needsEmailConfirmation: true, email: sanitizedEmail };
    }

    try {
      const { error: starterErr } = await upsertStarterProfile(data.user.id);
      if (starterErr) console.warn('Failed to create initial profile row:', starterErr);
    } catch (profileErr) {
      console.warn('Failed to create initial profile row:', profileErr);
    }

    try {
      const pendingCode = await AsyncStorage.getItem('pending_referral_code');
      if (pendingCode) {
        const { claimPendingReferralBoost } = await import('../services/profileBoostGrantsService');
        await claimPendingReferralBoost();
      }
    } catch (refErr) {
      console.warn('Failed to process referral code:', refErr);
    }

    if (firstName || lastName || birthday) {
      try {
        const profileUpdate: Record<string, any> = {};
        if (firstName) profileUpdate.first_name = firstName;
        if (lastName) profileUpdate.last_name = lastName;
        if (birthday) profileUpdate.birthday = birthday;
        await supabase.from('users').update(profileUpdate).eq('id', data.user.id);
      } catch (e) {
        console.warn('Failed to save name/birthday after sign-up:', e);
      }
    }

    if (role === 'host' && hostType) {
      try {
        const userUpdate: Record<string, any> = {
          first_name: firstName ?? null,
          last_name: lastName ?? null,
        };
        if (hostType) {
          userUpdate.onboarding_step = requirePersistedOnboardingStep('profile');
        }
        if (companyName) {
          userUpdate.company_name = companyName;
        }
        const { setMyHostSetup } = await import('../services/accountSetupService');
        await setMyHostSetup({ hostType });
        await supabase.from('users').update(userUpdate).eq('id', data.user.id);
      } catch (e) {
        console.warn('Failed to update host_type on users table:', e);
      }
    }

    if (role === 'host' && data.user.id) {
      await AsyncStorage.setItem(`@rhome/active_mode:${data.user.id}`, 'host');
      const hostBackup = {
        role: 'host',
        hostType: hostType || null,
        hasCompletedHostOnboarding: false,
        hostTypeLockedAt: null,
        activeMode: 'host',
      };
      await AsyncStorage.setItem(`@rhome/host_backup:${data.user.id}`, JSON.stringify(hostBackup));
    }

    await loadUserFromSupabase(data.session);
    return { needsEmailConfirmation: false, email: sanitizedEmail };
  };

  const completeOnboardingStep = async (requestedStep: 'profile' | 'hostType' | 'plan' | 'complete') => {
    if (!user) return;
    const step = toPersistedOnboardingStep(requestedStep);
    if (step === null) {
      console.warn('[Auth] Ignored invalid onboarding step.');
      return;
    }
    const latest = await StorageService.getCurrentUser() || user;
    // The stored copy can predate Terms acceptance (saved at sign-up). Never let it wipe the consent
    // recorded in this session, or the Consent gate comes back after each onboarding step.
    const consent = user.termsAcceptedAt ? { termsAcceptedAt: user.termsAcceptedAt, termsVersion: user.termsVersion } : {};
    const updated = { ...latest, ...consent, onboardingStep: step };
    await StorageService.setCurrentUser(updated);
    await StorageService.addOrUpdateUser(updated);

    try {
      await supabase
        .from('users')
        .update({ onboarding_step: step })
        .eq('id', user.id);
    } catch (e) {
      console.warn('[Auth] Supabase onboarding step sync failed:', e);
    }

    if (step === 'complete') {
      try {
        const { updateReferralProgress } = await import('../services/referralService');
        await updateReferralProgress(user.id, 'onboarded');
      } catch {}
    }

    setUser(updated);
  };

  const cancelHostSubscriptionAtPeriodEnd = async () => {
    if (!user || !user.hostSubscription || user.hostSubscription.plan === 'free') return;
    const expiresAt = user.hostSubscription.expiresAt
      ? new Date(user.hostSubscription.expiresAt)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const updatedUser: User = {
      ...user,
      hostSubscription: {
        ...user.hostSubscription,
        status: 'cancelling',
        scheduledPlan: 'free',
        scheduledChangeDate: expiresAt,
      },
    };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
    // public.subscriptions is server-written only; the cancellation itself is handled by the payment provider.
    console.log(`[Auth] Host subscription set to cancel at period end: ${expiresAt}`);
  };

  const reactivateHostSubscription = async () => {
    if (!user || !user.hostSubscription) return;
    const updatedUser: User = {
      ...user,
      hostSubscription: {
        ...user.hostSubscription,
        status: 'active',
        scheduledPlan: undefined,
        scheduledChangeDate: undefined,
      },
    };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
  };

  const cleanupAgentData = async (userId: string) => {
    try {
      await Promise.allSettled([
        supabase.from('agent_shortlists').delete().eq('agent_id', userId),
        supabase.from('groups').update({ group_status: 'dissolved' }).eq('created_by_agent', userId),
        // C-5: 'cancelled' is not an allowed status (agent_group_invites_status_check: pending/accepted/declined/expired).
        supabase.from('agent_group_invites').update({ status: 'expired' }).eq('agent_id', userId).eq('status', 'pending'),
        supabase.from('listings').update({ assigned_agent_id: null }).eq('assigned_agent_id', userId),
        supabase.from('team_members').delete().eq('member_id', userId),
      ]);
    } catch (e) {
      console.warn('[Auth] Agent data cleanup partial failure:', e);
    }
  };

  const softDeleteAccount = async () => {
    if (!user) throw new Error('You need to be signed in to delete your account.');

    // CTO-69: Sign in with Apple tokens are revoked when an Apple account is deleted (App Store 5.1.1(v)).
    // Best effort: if the person cancels the Apple sheet, or apple-revoke-token is not deployed / not configured,
    // deletion still goes ahead (never block deletion on it).
    await revokeAppleTokenBeforeDelete();

    // The server marks the account deleted (and hides profile/listings). Only if that succeeds do we
    // clean up and sign out; any failure is thrown so the screen shows the real reason.
    await invokeEdge('delete-account', { action: 'delete' });

    const deletingUserId = user.id;
    if (user.hostType === 'agent' || user.hostType === 'company') {
      await cleanupAgentData(deletingUserId);
    }
    beginSignOut();
    try {
      // Pass13 Bug #5: persist the restore notice before clearing/unmounting, wipe session keys synchronously, keep
      // the re-persist guard active across the /login reload, and keep endSignOut() after setUser(null).
      storeAccountDeletedNotice();
      AsyncStorage.removeItem(`@rhome/active_mode:${deletingUserId}`).catch(() => {});
      AsyncStorage.removeItem(`@rhome/host_backup:${deletingUserId}`).catch(() => {});
      await forceLocalSignOut(supabase.auth);
      if (Platform.OS === 'web') extendRepersistGuard(undefined, 15000);
      await StorageService.logoutAndReset();
      clearSentryUser();
      setUser(null);
    } finally {
      endSignOut();
    }
  };

  const recoverDeletedAccount = async () => {
    if (!user) throw new Error('You need to be signed in to restore your account.');
    await invokeEdge('delete-account', { action: 'recover' });
    const updatedUser: User = { ...user, isDeleted: false, deletedAt: undefined };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
  };

  const updateLastActive = async () => {
    if (!user) return;
    if (!shouldRunThrottled(`last_active:${user.id}`, ACTIVITY_WRITE_THROTTLE_MS)) return;
    const now = new Date();
    const updatedUser: User = { ...user, lastActiveAt: now };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
    try {
      await supabase.from('users').update({ last_active_at: now.toISOString() }).eq('id', user.id);
    } catch (e) {}
  };

  const logout = async () => {
    beginSignOut();
    try {
      await logoutInner();
    } finally {
      endSignOut();
      setUser(null);
    }
  };

  const logoutInner = async () => {
    // Pass 21: write is_online=false while the session JWT is still valid (after /logout it would 401).
    await markPresenceOfflineBeforeSignOut(user?.id);
    clearThrottleKey('last_active:');
    clearThrottleKey('presence_online:');
    lastAuthLoadAtRef.current.clear();
    setPasswordRecoveryActive(false);
    setPasswordRecoveryMode(false);
    if (user?.id) {
      removePushToken(user.id).catch((e) => console.warn('[Auth] Push token removal failed:', e));
      AsyncStorage.removeItem(`@rhome/active_mode:${user.id}`).catch(() => {});
      AsyncStorage.removeItem(`@rhome/host_backup:${user.id}`).catch(() => {});
    }
    // Best-effort remote revoke (bounded), then ALWAYS clear the stored session locally, even if the remote call
    // failed or timed out (otherwise the browser stays signed in on the next visit).
    try {
      await forceLocalSignOut(supabase.auth);
    } catch (e) {
      console.log('[Auth] Supabase signOut error (non-blocking):', e);
    }
    await StorageService.logoutAndReset();
    rcLogout().catch((e) => console.warn('[Auth] RevenueCat logout failed:', e));
    clearSentryUser();
  };

  const abandonSignup = async () => {
    try {
      const userId = user?.id;
      if (userId) {
        const { error: profileErr } = await supabase.from('profiles').delete().eq('user_id', userId);
        if (profileErr) console.log('[abandonSignup] Profile cleanup failed:', profileErr.message);

        const { error: userErr } = await supabase.from('users').update({ onboarding_step: requirePersistedOnboardingStep('profile') }).eq('id', userId);
        if (userErr) console.log('[abandonSignup] User update failed:', userErr.message);
      }
    } catch (err) {
      console.log('[abandonSignup] Cleanup error:', err);
    }
    beginSignOut();
    try {
      await forceLocalSignOut(supabase.auth);
      await StorageService.logoutAndReset();
      setUser(null);
    } finally {
      endSignOut();
    }
  };

  const resetPassword = async (email: string) => {
    const sanitizedEmail = email.trim().toLowerCase();
    if (Platform.OS !== 'web') {
      // PKCE reset bound to this device; the email link returns ?code=, never raw tokens.
      await requestNativePasswordReset(sanitizedEmail);
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(sanitizedEmail, {
      redirectTo: 'rhome://auth/reset-password',
    });
    if (error) throw error;
  };

  const clearPasswordRecovery = () => {
    setPasswordRecoveryActive(false);
    setPasswordRecoveryMode(false);
  };

  const getExpiryForCycle = (cycle: 'monthly' | '3month' | 'annual') => {
    const d = new Date();
    if (cycle === 'annual') d.setFullYear(d.getFullYear() + 1);
    else if (cycle === '3month') d.setMonth(d.getMonth() + 3);
    else d.setMonth(d.getMonth() + 1);
    return d;
  };

  const getBillingAmount = (plan: 'plus' | 'elite', cycle: 'monthly' | '3month' | 'annual') => {
    const prices = {
      plus: { monthly: 14.99, '3month': 40.47, annual: 149.30 },
      elite: { monthly: 29.99, '3month': 80.97, annual: 298.70 },
    };
    return prices[plan][cycle];
  };

  const upgradeToPlus = async (billingCycle: 'monthly' | '3month' | 'annual' = 'monthly', stripeSubscriptionId?: string) => {
    if (!user) return;
    const expiresAt = getExpiryForCycle(billingCycle);
    const amount = getBillingAmount('plus', billingCycle);
    const prevHistory = user.subscription?.billingHistory || [];
    const updatedUser: User = {
      ...user,
      subscription: {
        plan: 'plus',
        status: 'active',
        expiresAt,
        scheduledPlan: undefined,
        scheduledChangeDate: undefined,
        billingCycle,
        billingHistory: [{ date: new Date().toISOString(), amount, description: `Plus - ${billingCycle}` }, ...prevHistory].slice(0, 10),
      },
    };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    // The plan row in public.subscriptions is written by the payment webhook (service role), never from the browser.
    void stripeSubscriptionId;
    setUser(updatedUser);
    console.log('[Auth] Upgraded to Plus:', updatedUser.subscription);
    processReferralCommission(user.id, 'plus').catch(createErrorHandler('AuthContext', 'processReferralCommission'));
  };

  const upgradeToElite = async (billingCycle: 'monthly' | '3month' | 'annual' = 'monthly', stripeSubscriptionId?: string) => {
    if (!user) return;
    const expiresAt = getExpiryForCycle(billingCycle);
    const amount = getBillingAmount('elite', billingCycle);
    const prevHistory = user.subscription?.billingHistory || [];
    const updatedUser: User = {
      ...user,
      subscription: {
        plan: 'elite',
        status: 'active',
        expiresAt,
        scheduledPlan: undefined,
        scheduledChangeDate: undefined,
        billingCycle,
        billingHistory: [{ date: new Date().toISOString(), amount, description: `Elite - ${billingCycle}` }, ...prevHistory].slice(0, 10),
      },
    };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    // The plan row in public.subscriptions is written by the payment webhook (service role), never from the browser.
    void stripeSubscriptionId;
    setUser(updatedUser);
    console.log('[Auth] Upgraded to Elite:', updatedUser.subscription);
    processReferralCommission(user.id, 'elite').catch(createErrorHandler('AuthContext', 'processReferralCommission'));
  };

  const downgradeToPlan = async (targetPlan: 'basic' | 'plus') => {
    if (!user || !user.subscription) return;

    const currentPlan = user.subscription.plan;
    let expiresAt = user.subscription.expiresAt 
      ? new Date(user.subscription.expiresAt)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    if (!user.subscription.expiresAt) {
      const tempUser: User = {
        ...user,
        subscription: {
          ...user.subscription,
          expiresAt,
        },
      };
      await StorageService.setCurrentUser(tempUser);
      await StorageService.addOrUpdateUser(tempUser);
    }

    const updatedUser: User = {
      ...user,
      subscription: {
        ...user.subscription,
        expiresAt,
        scheduledPlan: targetPlan,
        scheduledChangeDate: expiresAt,
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
    console.log(`[Auth] Scheduled downgrade from ${currentPlan} to ${targetPlan} on ${expiresAt}`);
  };

  const cancelSubscription = async () => {
    if (!user || !user.subscription) return;

    const currentPlan = user.subscription.plan;
    if (currentPlan === 'basic') {
      return;
    }

    let expiresAt = user.subscription.expiresAt 
      ? new Date(user.subscription.expiresAt)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    if (!user.subscription.expiresAt) {
      const tempUser: User = {
        ...user,
        subscription: {
          ...user.subscription,
          expiresAt,
        },
      };
      await StorageService.setCurrentUser(tempUser);
      await StorageService.addOrUpdateUser(tempUser);
    }

    const updatedUser: User = {
      ...user,
      subscription: {
        ...user.subscription,
        expiresAt,
        status: 'cancelled',
        scheduledPlan: 'basic',
        scheduledChangeDate: expiresAt,
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
    console.log(`[Auth] Cancelled ${currentPlan} subscription. Access until ${expiresAt}`);
  };

  const reactivateSubscription = async () => {
    if (!user || !user.subscription) return;

    const updatedUser: User = {
      ...user,
      subscription: {
        ...user.subscription,
        status: 'active',
        scheduledPlan: undefined,
        scheduledChangeDate: undefined,
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
    console.log(`[Auth] Reactivated subscription for ${user.subscription.plan}`);
  };

  const cancelSubscriptionAtPeriodEnd = async () => {
    if (!user || !user.subscription || user.subscription.plan === 'basic') return;
    const expiresAt = user.subscription.expiresAt
      ? new Date(user.subscription.expiresAt)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const updatedUser: User = {
      ...user,
      subscription: {
        ...user.subscription,
        status: 'cancelling',
        expiresAt,
        scheduledPlan: 'basic',
        scheduledChangeDate: expiresAt,
      },
    };
    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
    console.log(`[Auth] Subscription set to cancel at period end: ${expiresAt}`);
  };

  const getSubscriptionDetails = () => {
    const sub = user?.subscription;
    const cycle = sub?.billingCycle || 'monthly';
    const plan = sub?.plan || 'basic';
    const expiresAt = sub?.expiresAt ? new Date(sub.expiresAt) : new Date();
    const nextRenewalDate = expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    let renewalAmount = 0;
    if (plan === 'plus' || plan === 'elite') {
      renewalAmount = getBillingAmount(plan, cycle as 'monthly' | '3month' | 'annual');
    }
    const billingHistory = sub?.billingHistory || [];
    return { nextRenewalDate, renewalAmount, billingCycle: cycle, billingHistory };
  };

  const SAFE_UPDATE_FIELDS = new Set([
    'name', 'firstName', 'lastName', 'bio', 'profilePicture', 'coverPhoto', 'photos',
    'occupation', 'company', 'school', 'aboutMe', 'zodiacSign',
    'brokerageName', 'brokerageLicense', 'licenseNumber', 'licenseState', 'licensingState',
    'agencyName', 'companyName', 'unitsManaged',
    'role', 'activeMode', 'hasCompletedHostOnboarding',
    'hostType', 'hostTypeLockedAt', 'hostTypeChangeRequested',
    'licenseVerificationStatus', 'licenseVerified', 'licenseVerifiedAt',
    'licenseDocumentUrl',
    'preferred_neighborhoods', 'interestTags', 'profileData',
    'zip_code', 'ideal_roommate_text', 'pi_parsed_preferences',
    'desired_roommate_count', 'desired_bedroom_count',
    'household_gender_preference', 'pi_auto_match_enabled', 'pi_last_match_attempt',
    'notificationPreferences', 'privacySettings', 'verification', 'acceptAgentOffers',
    'searchPaused', 'searchPausedAt',
    'search_paused', 'search_paused_at',
    'hostSubscription', 'subscription', 'agentPlan', 'companyPlan',
    'purchases',
  ]);

  // Local-only mirror of a birthday the server already saved (submit_my_birthday). Deliberately NOT part of updateUser:
  // 'birthday' stays out of SAFE_UPDATE_FIELDS so no client call can write users.birthday directly.
  const applyServerBirthday = async (birthday: string) => {
    const value = String(birthday || '').trim();
    if (!user || !value) return;
    const next: User = { ...user, birthday: value };
    setUser((curr) => (curr && curr.id === user.id ? { ...curr, birthday: value } : curr));
    try {
      await StorageService.setCurrentUser(next);
      await StorageService.addOrUpdateUser(next);
    } catch (err) {
      createErrorHandler('AuthContext', 'applyServerBirthday')(err);
    }
  };

  const applyLocalProfileData = useCallback(async (partial: Record<string, any>) => {
    const cur = userRef.current;
    if (!cur || !partial) return;
    const next: User = {
      ...cur,
      profileData: { ...(cur.profileData || {}), ...partial },
    };
    userRef.current = next;
    setUser((prev) => (prev && prev.id === cur.id ? { ...prev, profileData: { ...(prev.profileData || {}), ...partial } } : prev));
    try {
      await StorageService.setCurrentUser(next);
      await StorageService.addOrUpdateUser(next);
    } catch (err) {
      createErrorHandler('AuthContext', 'applyLocalProfileData')(err);
    }
  }, []);

  const updateUser = async (updates: Partial<User>) => {
    if (!user) return;

    const safeUpdates = Object.fromEntries(
      Object.entries(updates).filter(([key]) => SAFE_UPDATE_FIELDS.has(key))
    ) as Partial<User>;

    if (Object.keys(safeUpdates).length === 0) {
      console.warn('[Auth] No safe fields in update request, ignoring:', Object.keys(updates));
      return;
    }

    const updatedUser: User = {
      ...user,
      ...safeUpdates,
      profileData: safeUpdates.profileData
        ? { ...user.profileData, ...safeUpdates.profileData }
        : user.profileData,
    };

    setUser(updatedUser);

    // The save failed on the server: put the on-screen values back (only the fields this call changed), keep the person
    // signed in, and tell them. Before this, the failure was only logged and the screen kept showing unsaved values.
    const previousUser = user;
    const revertFailedProfileSave = () => {
      setUser((curr) => {
        if (!curr || curr.id !== previousUser.id) return curr;
        const restored: any = { ...curr };
        for (const key of Object.keys(safeUpdates)) restored[key] = (previousUser as any)[key];
        StorageService.setCurrentUser(restored).catch(createErrorHandler('AuthContext', 'revertFailedProfileSave'));
        return restored as User;
      });
      showUserNotice(PROFILE_SAVE_FAILED_TEXT);
    };

    setTimeout(async () => {
      try {
        const storagePromises: Promise<any>[] = [
          StorageService.setCurrentUser(updatedUser),
          StorageService.addOrUpdateUser(updatedUser),
        ];

        if (updates.activeMode !== undefined && updatedUser.id) {
          storagePromises.push(
            AsyncStorage.setItem(`@rhome/active_mode:${updatedUser.id}`, updates.activeMode)
          );
        }

        if (updatedUser.id && (updates.role === 'host' || updates.hostType || updates.hasCompletedHostOnboarding)) {
          const hostBackup = {
            role: updatedUser.role,
            hostType: updatedUser.hostType || null,
            hasCompletedHostOnboarding: updatedUser.hasCompletedHostOnboarding || false,
            hostTypeLockedAt: updatedUser.hostTypeLockedAt || null,
            activeMode: updatedUser.activeMode || 'host',
          };
          storagePromises.push(
            AsyncStorage.setItem(`@rhome/host_backup:${updatedUser.id}`, JSON.stringify(hostBackup))
          );
        }

        await Promise.allSettled(storagePromises);

        if (updatedUser.role === 'renter' && (updates.photos || updates.zodiacSign !== undefined || updates.profileData)) {
          const roommateProfiles = await StorageService.getRoommateProfiles();
          const profileIndex = roommateProfiles.findIndex(p => p.id === updatedUser.id);

          if (profileIndex >= 0) {
            const updatedProfile = {
              ...roommateProfiles[profileIndex],
              ...(updates.photos && { photos: updates.photos }),
              ...(updates.zodiacSign !== undefined && { zodiacSign: updates.zodiacSign }),
              ...(updates.profileData?.bio && { bio: updates.profileData.bio }),
              ...(updates.profileData?.budget && { budget: updates.profileData.budget }),
              ...(updates.profileData?.lookingFor !== undefined && { lookingFor: updates.profileData.lookingFor }),
              ...(updates.profileData?.occupation && { occupation: updates.profileData.occupation }),
              ...(updates.profileData?.location && {
                preferences: {
                  ...roommateProfiles[profileIndex].preferences,
                  location: updates.profileData.location,
                }
              }),
            };
            roommateProfiles[profileIndex] = updatedProfile;
            await StorageService.setRoommateProfiles(roommateProfiles);
          }
        }
        const supabaseFields: Record<string, any> = {};
        if (updates.acceptAgentOffers !== undefined) supabaseFields.accept_agent_offers = updates.acceptAgentOffers;
        if (updates.privacySettings !== undefined) supabaseFields.privacy_settings = updates.privacySettings;
        if (updates.notificationPreferences !== undefined) supabaseFields.notification_preferences = updates.notificationPreferences;
        if (updates.name !== undefined) supabaseFields.full_name = updates.name;
        if (updates.firstName !== undefined) supabaseFields.first_name = updates.firstName;
        if (updates.lastName !== undefined) supabaseFields.last_name = updates.lastName;
        if (updates.profilePicture !== undefined) supabaseFields.avatar_url = updates.profilePicture;
        else if (updates.photos !== undefined && avatarForPhotos(updates.photos)) supabaseFields.avatar_url = avatarForPhotos(updates.photos);
        if (updates.profileData?.bio !== undefined) supabaseFields.bio = updates.profileData.bio;
        if (updates.profileData?.occupation !== undefined) supabaseFields.occupation = updates.profileData.occupation;
        if (updates.profileData?.location !== undefined) supabaseFields.location = updates.profileData.location;
        if (updates.profileData?.neighborhood !== undefined) supabaseFields.neighborhood = updates.profileData.neighborhood;
        if (updates.profileData?.city !== undefined) supabaseFields.city = updates.profileData.city;
        if (updates.profileData?.state !== undefined) supabaseFields.state = updates.profileData.state;
        if (updates.age !== undefined) supabaseFields.age = updates.age;
        if (updates.birthday !== undefined) supabaseFields.birthday = updates.birthday;
        if (updates.zodiacSign !== undefined) supabaseFields.zodiac_sign = updates.zodiacSign;
        if (updates.gender !== undefined) supabaseFields.gender = updates.gender;
        if (updates.licenseNumber !== undefined) supabaseFields.license_number = updates.licenseNumber;
        if (updates.licenseState !== undefined) supabaseFields.license_state = updates.licenseState;
        if (updates.licenseDocumentUrl !== undefined) supabaseFields.license_document_url = updates.licenseDocumentUrl;
        if (updates.agencyName !== undefined) supabaseFields.agency_name = updates.agencyName;
        if (updates.companyName !== undefined) supabaseFields.company_name = updates.companyName;
        // brokerage_license, licensing_state and units_managed do not exist in production; keep these only in local user data.

        // Role, host type, its 24h lock and the license 'pending' status are server-controlled: they go through
        // set_my_host_setup. Verification flags (license_verified, identity_verified, verification, ...) are
        // written only by the verification functions/webhooks and are never sent from the client.
        const licenseStatusWanted = ['pending', 'manual_review'].includes(updates.licenseVerificationStatus as string);
        const wantsHostSetup = updates.role !== undefined || updates.hostType !== undefined
          || !!updates.hostTypeLockedAt || updates.hostTypeChangeRequested !== undefined || licenseStatusWanted;
        if (wantsHostSetup) {
          try {
            const { setMyHostSetup } = await import('../services/accountSetupService');
            await setMyHostSetup({
              role: updates.role === 'renter' || updates.role === 'host' ? updates.role : undefined,
              hostType: updates.hostType as any,
              lock: !!updates.hostTypeLockedAt,
              changeRequested: updates.hostTypeChangeRequested,
              licenseStatus: licenseStatusWanted ? (updates.licenseVerificationStatus as any) : undefined,
            });
          } catch (err: any) {
            console.log('[Auth] Host setup sync failed:', err?.message || err);
          }
        }

        const userColumns: Record<string, any> = stripLockedUserColumns(supabaseFields);
        if (Object.keys(userColumns).length > 0) {
          userColumns.updated_at = new Date().toISOString();
          try {
            const { error } = await supabase.from('users').update(userColumns).eq('id', user.id);
            if (error) {
              console.log('[Auth] Supabase user sync failed:', error.message);
              revertFailedProfileSave();
            }
          } catch (err) {
            console.log('[Auth] Supabase user sync error:', err);
            revertFailedProfileSave();
          }
        }

        const profileFields: Record<string, any> = {};
        if (updates.activeMode !== undefined) profileFields.active_mode = updates.activeMode;
        if (updates.hasCompletedHostOnboarding !== undefined) profileFields.has_completed_host_onboarding = updates.hasCompletedHostOnboarding;
        if (Object.keys(profileFields).length > 0 && isSupabaseConfigured && user.id) {
          supabase.from('profiles').update(profileFields).eq('user_id', user.id)
            .then(({ error }) => {
              if (error) console.log('[Auth] Profile sync for host fields failed:', error.message);
            })
            .catch(createErrorHandler('AuthContext', 'syncProfileHostFields'));
        }

        if (updates.profileData?.preferences) {
          try {
            const p = updates.profileData.preferences as Record<string, any>;
            const prefUpdate: Record<string, any> = {};
            if (p.sleepSchedule !== undefined && p.sleepSchedule !== '') {
              const sleepMap: Record<string, string> = {
                early_sleeper: 'early_bird', early_bird: 'early_bird',
                late_sleeper: 'night_owl', night_owl: 'night_owl',
                normal: 'normal', flexible: 'flexible', irregular: 'flexible',
              };
              prefUpdate.sleep_schedule = sleepMap[String(p.sleepSchedule)] ?? String(p.sleepSchedule);
            }
            if (p.cleanliness !== undefined && p.cleanliness !== '') {
              const cleanMap: Record<string, number> = { very_tidy: 5, moderately_tidy: 4, relaxed: 2 };
              const n = typeof p.cleanliness === 'number' ? p.cleanliness : cleanMap[String(p.cleanliness)] ?? Number(p.cleanliness);
              if (Number.isFinite(n) && n >= 1 && n <= 5) prefUpdate.cleanliness = Math.round(n);
            }
            if (p.noiseTolerance !== undefined && p.noiseTolerance !== '') {
              const noiseMap: Record<string, number> = { prefer_quiet: 1, normal_noise: 3, loud_environments: 5 };
              const n = typeof p.noiseTolerance === 'number' ? p.noiseTolerance : noiseMap[String(p.noiseTolerance)] ?? Number(p.noiseTolerance);
              if (Number.isFinite(n) && n >= 1 && n <= 5) prefUpdate.noise_tolerance = Math.round(n);
            }
            if (p.guestPolicy !== undefined && p.guestPolicy !== '') {
              const guestText = String(p.guestPolicy);
              prefUpdate.guest_policy = guestText;
              const legacyGuestMap: Record<string, string> = {
                prefer_no_guests: 'rarely', rarely: 'rarely',
                occasionally: 'occasionally', sometimes: 'sometimes',
                frequently: 'often', often: 'often',
              };
              if (legacyGuestMap[guestText]) prefUpdate.guests = legacyGuestMap[guestText];
            }
            if (Object.keys(prefUpdate).length > 0) {
              const { error: prefErr } = await supabase
                .from('profiles')
                .update(prefUpdate)
                .eq('user_id', user.id);
              if (prefErr) console.log('[Auth] lifestyle preferences sync failed:', prefErr.message);
            }
          } catch (err) {
            console.log('[Auth] lifestyle preferences sync error:', err);
          }
        }

        if (updates.profileData?.profileNote !== undefined) {
          try {
            const noteValue = updates.profileData.profileNote?.trim() || null;
            await supabase
              .from('profiles')
              .update({
                // Phone check Dec 7 2026: the live profiles table has no profile_note_updated_at, so sending it made every note save fail.
                profile_note: noteValue,
              })
              .eq('user_id', user.id);
          } catch (err) {
            console.log('[Auth] profile_note sync error:', err);
          }
        }

        if (updates.ideal_roommate_text !== undefined) {
          try {
            const textValue = updates.ideal_roommate_text?.trim() || null;
            await supabase
              .from('profiles')
              .update({ ideal_roommate_text: textValue })
              .eq('user_id', user.id);
          } catch (err) {
            console.log('[Auth] ideal_roommate_text sync error:', err);
          }
        }
      } catch (err) {
        console.warn('[Auth] Background sync error:', err);
        showUserNotice(PROFILE_SAVE_FAILED_TEXT);
      }
    }, 0);
  };

  const resetDailyMessagesIfNeeded = async (u: User): Promise<User> => {
    const today = new Date().toISOString().split('T')[0];
    const resetDate = u.messagingData?.dailyMessageResetDate?.split('T')[0];
    if (resetDate !== today) {
      const updated: User = {
        ...u,
        messagingData: {
          dailyMessageCount: 0,
          dailyMessageResetDate: new Date().toISOString(),
          activeChatsCount: u.messagingData?.activeChatsCount ?? 0,
          coldMessagesUsedThisMonth: u.messagingData?.coldMessagesUsedThisMonth ?? 0,
          coldMessagesResetDate: u.messagingData?.coldMessagesResetDate ?? new Date().toISOString(),
        },
      };
      await StorageService.setCurrentUser(updated);
      await StorageService.addOrUpdateUser(updated);
      return updated;
    }
    return u;
  };

  const incrementMessageCount = async () => {
    if (!user) return;

    const today = new Date().toISOString().split('T')[0];
    const resetDate = user.messagingData?.dailyMessageResetDate?.split('T')[0];
    const currentDaily = resetDate === today ? (user.messagingData?.dailyMessageCount ?? 0) : 0;

    const updatedUser: User = {
      ...user,
      messageCount: (user.messageCount || 0) + 1,
      messagingData: {
        dailyMessageCount: currentDaily + 1,
        dailyMessageResetDate: new Date().toISOString(),
        activeChatsCount: user.messagingData?.activeChatsCount ?? 0,
        coldMessagesUsedThisMonth: user.messagingData?.coldMessagesUsedThisMonth ?? 0,
        coldMessagesResetDate: user.messagingData?.coldMessagesResetDate ?? new Date().toISOString(),
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
  };

  const canSendMessage = (): boolean => {
    if (!user) return false;

    const plan = betaPlan(user.subscription?.plan || 'basic');
    if (plan === 'elite') return true;

    const today = new Date().toISOString().split('T')[0];
    const resetDate = user.messagingData?.dailyMessageResetDate?.split('T')[0];
    const dailyCount = resetDate === today ? (user.messagingData?.dailyMessageCount ?? 0) : 0;

    const limit = plan === 'plus' ? 200 : 20;
    return dailyCount < limit;
  };

  const canBoost = (): { canBoost: boolean; reason?: string; requiresPayment?: boolean; nextAvailableAt?: string; hasFreeBoost?: boolean } => {
    if (!user) return { canBoost: false, reason: 'Not logged in' };

    const plan = betaPlan(user.subscription?.plan || 'basic');

    if (user.boostData?.isBoosted && user.boostData.boostExpiresAt) {
      if (new Date().getTime() < new Date(user.boostData.boostExpiresAt).getTime()) {
        return { canBoost: false, reason: 'Boost is already active' };
      }
    }

    if (plan === 'basic') {
      return { canBoost: true, requiresPayment: true, hasFreeBoost: false };
    }

    if (plan === 'elite') {
      return { canBoost: true, hasFreeBoost: true };
    }

    if (plan === 'plus') {
      const nextFree = user.boostData?.nextFreeBoostAvailableAt;
      if (nextFree && new Date() < new Date(nextFree)) {
        return {
          canBoost: true,
          requiresPayment: true,
          hasFreeBoost: false,
          nextAvailableAt: nextFree,
          reason: `Next free boost available on ${new Date(nextFree).toLocaleDateString()}`,
        };
      }
      return { canBoost: true, hasFreeBoost: true };
    }

    return { canBoost: false };
  };

  // Profile (renter) boosts are OFF (Errol, Dec 7 2026: renter payments stay off, no renter boost purchase).
  // These used to mark the profile boosted locally and insert into public.boosts without any payment;
  // client writes to public.boosts are revoked by draft 73. Listing boosts for hosts live in listingBoostService.
  const PROFILE_BOOSTS_OFF = { success: false, message: 'Profile boosts are coming soon.' } as const;
  const activateBoost = async (_durationHoursParam?: number): Promise<{ success: boolean; message: string }> => {
    if (!user) return { success: false, message: 'Not logged in' };
    return { ...PROFILE_BOOSTS_OFF };
  };

  const purchaseBoost = async (_price?: number, _durationHours?: number): Promise<{ success: boolean; message: string }> => {
    if (!user) return { success: false, message: 'Not logged in' };
    return { ...PROFILE_BOOSTS_OFF };
  };

  const checkAndUpdateBoostStatus = async () => {
    if (!user) return;

    if (user.boostData?.isBoosted && user.boostData.boostExpiresAt) {
      if (new Date().getTime() >= new Date(user.boostData.boostExpiresAt).getTime()) {
        const plan = user.subscription?.plan || 'basic';
        let notifBody = 'Your profile boost has ended.';
        if (plan === 'plus') {
          const nextFree = user.boostData.nextFreeBoostAvailableAt;
          notifBody = nextFree
            ? `Boost again — your next free boost is available ${new Date(nextFree).toLocaleDateString()}`
            : 'Boost again — your next free boost is available now';
        } else if (plan === 'elite') {
          notifBody = 'Activate a new boost anytime from your profile';
        }

        const notification: Notification = {
          id: `boost-expired-${Date.now()}`,
          userId: user.id,
          type: 'system',
          title: 'Your Profile Boost Expired',
          body: notifBody,
          isRead: false,
          createdAt: new Date().toISOString(),
        };
        await StorageService.addNotification(notification);

        const updatedUser: User = {
          ...user,
          boostData: {
            ...user.boostData,
            isBoosted: false,
          },
        };

        await StorageService.setCurrentUser(updatedUser);
        await StorageService.addOrUpdateUser(updatedUser);
        setUser(updatedUser);

        try {
          await deactivateExpiredBoosts(user.id);
          console.log('[Auth] Expired boosts deactivated in Supabase');
        } catch (err) {
          console.log('[Auth] Supabase deactivate expired boosts failed:', err);
        }
      }
    }
  };

  const purchaseUndoPass = async (): Promise<{ success: boolean; message: string }> => {
    if (!RENTER_PAYMENTS_ENABLED) {
      return { success: false, message: RENTER_UPGRADES_COMING_COPY };
    }
    if (!user) {
      return { success: false, message: 'Not logged in' };
    }

    if (!user.paymentMethods || user.paymentMethods.length === 0) {
      return { success: false, message: 'Please add a payment method first' };
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    const updatedUser: User = {
      ...user,
      undoPassData: {
        hasUndoPass: true,
        undoPassExpiresAt: expiresAt,
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);

    return { success: true, message: '24-Hour Pass activated! Unlimited undos for 24 hours.' };
  };

  const hasActiveUndoPass = (): boolean => {
    if (!user) return false;

    const userPlan = user.subscription?.plan || 'basic';
    if (userPlan === 'plus' || userPlan === 'elite') {
      return true;
    }

    if (!user.undoPassData?.hasUndoPass) return false;

    const now = new Date();
    const expiresAt = user.undoPassData.undoPassExpiresAt 
      ? new Date(user.undoPassData.undoPassExpiresAt)
      : null;

    return expiresAt ? expiresAt > now : false;
  };

  const getActiveChatLimit = (): number => {
    if (!user) return 3;
    const userPlan = user.subscription?.plan || 'basic';
    if (userPlan === 'elite') return Infinity;
    if (userPlan === 'plus') return 10;
    if (isPlaceSeeker()) return 10;
    return 3;
  };

  const canStartNewChat = async (conversationId: string): Promise<{ canStart: boolean; limit: number; current: number; reason?: string }> => {
    if (!user) {
      return { canStart: false, limit: 3, current: 0, reason: 'Not logged in' };
    }

    const limit = getActiveChatLimit();
    if (limit === Infinity) {
      return { canStart: true, limit, current: user.messagingData?.activeChatsCount || 0 };
    }

    const conversations = await StorageService.getConversations();
    const activeChats = conversations.filter(conv => {
      if (!conv.messages || conv.messages.length === 0) return false;
      return conv.messages.some(msg => msg.senderId === user.id);
    });

    const current = activeChats.length;
    const isCurrentChatActive = activeChats.some(conv => conv.id === conversationId);

    if (isCurrentChatActive || current < limit) {
      return { canStart: true, limit, current };
    }

    const userPlan = user.subscription?.plan || 'basic';
    return {
      canStart: false,
      limit,
      current,
      reason: userPlan === 'basic'
        ? 'Basic users can have 3 active chats at once. Close a chat to start a new one.'
        : `You've reached your active chat limit (${current}/${limit}). Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.`,
    };
  };

  const incrementActiveChatCount = async (conversationId: string): Promise<void> => {
    if (!user) return;

    const conversations = await StorageService.getConversations();
    const activeChats = conversations.filter(conv => {
      if (!conv.messages || conv.messages.length === 0) return false;
      return conv.messages.some(msg => msg.senderId === user.id);
    });

    const newCount = activeChats.length;
    const updatedUser: User = {
      ...user,
      activeChatsCount: newCount,
      messagingData: {
        ...user.messagingData!,
        dailyMessageCount: user.messagingData?.dailyMessageCount ?? 0,
        dailyMessageResetDate: user.messagingData?.dailyMessageResetDate ?? new Date().toISOString(),
        activeChatsCount: newCount,
        coldMessagesUsedThisMonth: user.messagingData?.coldMessagesUsedThisMonth ?? 0,
        coldMessagesResetDate: user.messagingData?.coldMessagesResetDate ?? new Date().toISOString(),
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
  };

  const canRewind = (): { canRewind: boolean; remaining: number; limit: number; message?: string } => {
    if (!user) {
      return { canRewind: false, remaining: 0, limit: 0, message: 'Not logged in' };
    }

    const userPlan = user.subscription?.plan || 'basic';
    const userStatus = user.subscription?.status || 'active';

    if (userPlan === 'elite' && userStatus === 'active') {
      return { canRewind: true, remaining: Infinity, limit: Infinity };
    }

    if (userPlan === 'plus' && userStatus === 'active') {
      const now = new Date();
      const lastReset = user.rewindData?.lastRewindReset 
        ? new Date(user.rewindData.lastRewindReset)
        : null;

      let rewindsUsed = user.rewindData?.rewindsUsedToday || 0;

      if (!lastReset || !isSameDay(lastReset, now)) {
        rewindsUsed = 0;
      }

      const limit = 5;
      const remaining = Math.max(0, limit - rewindsUsed);

      if (remaining > 0) {
        return { canRewind: true, remaining, limit };
      } else {
        return { 
          canRewind: false, 
          remaining: 0, 
          limit,
          message: 'Daily rewind limit reached (5/5). Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99. You can also wait until tomorrow.'
        };
      }
    }

    if (userPlan === 'basic') {
      const now = new Date();
      const lastReset = user.rewindData?.lastRewindReset 
        ? new Date(user.rewindData.lastRewindReset)
        : null;

      let rewindsUsed = user.rewindData?.rewindsUsedToday || 0;

      if (!lastReset || !isSameDay(lastReset, now)) {
        rewindsUsed = 0;
      }

      // Dec 7 2026 (Errol 9:29 PM ET): Basic renters get 3 free undos a day (server: private.renter_addon_config.basic_daily_undos).
      const limit = 3;
      const remaining = Math.max(0, limit - rewindsUsed);

      if (remaining > 0) {
        return { canRewind: true, remaining, limit };
      }

      if (user.undoPassData?.hasUndoPass) {
        const expiresAt = user.undoPassData.undoPassExpiresAt 
          ? new Date(user.undoPassData.undoPassExpiresAt)
          : null;

        if (expiresAt && expiresAt > now) {
          return { canRewind: true, remaining: 1, limit: 1 };
        }
      }

      return { 
        canRewind: false, 
        remaining: 0, 
        limit,
        message: 'Daily rewinds used (3/3). Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.'
      };
    }

    return { 
      canRewind: false, 
      remaining: 0, 
      limit: 0,
      message: 'Rewind not available.'
    };
  };

  const isSameDay = (date1: Date, date2: Date): boolean => {
    return date1.getFullYear() === date2.getFullYear() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getDate() === date2.getDate();
  };

  const useRewind = async (): Promise<void> => {
    if (!user) return;

    const userPlan = user.subscription?.plan || 'basic';
    const userStatus = user.subscription?.status || 'active';

    if (userPlan === 'elite' && userStatus === 'active') {
      return;
    }

    if (userPlan === 'plus' && userStatus === 'active') {
      const now = new Date();
      const lastReset = user.rewindData?.lastRewindReset 
        ? new Date(user.rewindData.lastRewindReset)
        : null;

      let rewindsUsed = user.rewindData?.rewindsUsedToday || 0;

      if (!lastReset || !isSameDay(lastReset, now)) {
        rewindsUsed = 0;
      }

      const updatedUser: User = {
        ...user,
        rewindData: {
          rewindsUsedToday: rewindsUsed + 1,
          lastRewindReset: now,
        },
      };

      await StorageService.setCurrentUser(updatedUser);
      await StorageService.addOrUpdateUser(updatedUser);
      setUser(updatedUser);

      console.log('[Auth] Rewind used. Total today:', rewindsUsed + 1);
      return;
    }

    if (userPlan === 'basic') {
      const now = new Date();
      const lastReset = user.rewindData?.lastRewindReset 
        ? new Date(user.rewindData.lastRewindReset)
        : null;

      let rewindsUsed = user.rewindData?.rewindsUsedToday || 0;

      if (!lastReset || !isSameDay(lastReset, now)) {
        rewindsUsed = 0;
      }

      if (rewindsUsed < 3) { // Basic: 3 free undos a day (Errol, Dec 7 2026 9:29 PM ET)
        const updatedUser: User = {
          ...user,
          rewindData: {
            rewindsUsedToday: rewindsUsed + 1,
            lastRewindReset: now,
          },
        };

        await StorageService.setCurrentUser(updatedUser);
        await StorageService.addOrUpdateUser(updatedUser);
        setUser(updatedUser);

        console.log('[Auth] Free daily rewind used (Basic tier)');
        return;
      }

      if (user.undoPassData?.hasUndoPass) {
        await StorageService.consumeUndoPass(user.id);

        const updatedUser: User = {
          ...user,
          undoPassData: {
            hasUndoPass: false,
            undoPassExpiresAt: undefined,
          },
        };

        setUser(updatedUser);
        console.log('[Auth] 24h undo pass consumed');
        return;
      }

    }
  };

  const canSuperLike = (): { canSuperLike: boolean; remaining: number; limit: number; message?: string } => {
    if (!user) {
      return { canSuperLike: false, remaining: 0, limit: 0, message: 'Not logged in' };
    }

    const userPlan = user.subscription?.plan || 'basic';
    const userStatus = user.subscription?.status || 'active';

    if (userPlan === 'elite' && userStatus === 'active') {
      return { canSuperLike: true, remaining: Infinity, limit: Infinity };
    }

    const now = new Date();
    const lastReset = user.superLikeData?.lastSuperLikeReset 
      ? new Date(user.superLikeData.lastSuperLikeReset)
      : null;

    let superLikesUsed = user.superLikeData?.superLikesUsedToday || 0;

    if (!lastReset || !isSameDay(lastReset, now)) {
      superLikesUsed = 0;
    }

    const limit = userPlan === 'plus' && userStatus === 'active' ? 3 : 1;
    const remaining = Math.max(0, limit - superLikesUsed);

    if (remaining > 0) {
      return { canSuperLike: true, remaining, limit };
    }

    return { 
      canSuperLike: false, 
      remaining: 0, 
      limit,
      message: `You've used all ${limit} Super Interest${limit > 1 ? 's' : ''} today. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.` 
    };
  };

  const useSuperLike = async (): Promise<void> => {
    if (!user) return;

    const userPlan = user.subscription?.plan || 'basic';
    const userStatus = user.subscription?.status || 'active';

    if (userPlan === 'elite' && userStatus === 'active') {
      return;
    }

    const now = new Date();
    const lastReset = user.superLikeData?.lastSuperLikeReset 
      ? new Date(user.superLikeData.lastSuperLikeReset)
      : null;

    let superLikesUsed = user.superLikeData?.superLikesUsedToday || 0;

    if (!lastReset || !isSameDay(lastReset, now)) {
      superLikesUsed = 0;
    }

    const dailyLimit = userPlan === 'plus' && userStatus === 'active' ? 3 : 1;

    if (superLikesUsed < dailyLimit) {
      const updatedUser: User = {
        ...user,
        superLikeData: {
          superLikesUsedToday: superLikesUsed + 1,
          lastSuperLikeReset: now,
        },
      };

      await StorageService.setCurrentUser(updatedUser);
      await StorageService.addOrUpdateUser(updatedUser);
      setUser(updatedUser);

      console.log('[Auth] Super Like used:', { plan: userPlan, used: superLikesUsed + 1, limit: dailyLimit });
      return;
    }

  };

  const blockUserAction = async (blockedUserId: string) => {
    if (!user) return;
    await StorageService.blockUser(user.id, blockedUserId);
    const updatedBlockedUsers = [...(user.blockedUsers || []), blockedUserId];
    const updatedUser: User = { ...user, blockedUsers: updatedBlockedUsers };
    await StorageService.setCurrentUser(updatedUser);
    setUser(updatedUser);
  };

  const unblockUserAction = async (blockedUserId: string) => {
    if (!user) return;
    await StorageService.unblockUser(user.id, blockedUserId);
    const updatedBlockedUsers = (user.blockedUsers || []).filter(id => id !== blockedUserId);
    const updatedUser: User = { ...user, blockedUsers: updatedBlockedUsers };
    await StorageService.setCurrentUser(updatedUser);
    setUser(updatedUser);
  };

  const reportUserAction = async (reportedUserId: string, reason: string) => {
    if (!user) throw new Error('Sign in to report.');
    // Reports must reach public.reports so they show in the admin Moderation queue. This used to write only to
    // on-device storage, so native roommate and chat reports never reached moderators.
    await moderationReportUser(user.id, reportedUserId, reason);
    // The server has saved the report. A local cache failure must not turn this into a failed report.
    await StorageService.reportUser(user.id, reportedUserId, reason).catch(() => {});
    const updatedReportedUsers = [...(user.reportedUsers || []), { userId: reportedUserId, reason, reportedAt: new Date().toISOString() }];
    const updatedUser: User = { ...user, reportedUsers: updatedReportedUsers };
    await StorageService.setCurrentUser(updatedUser).catch(() => {});
    setUser(updatedUser);
  };

  const isUserBlockedCheck = (otherUserId: string): boolean => {
    if (!user) return false;
    return (user.blockedUsers || []).includes(otherUserId);
  };

  const isBasicUser = (): boolean => {
    const plan = user?.subscription?.plan || 'basic';
    const status = user?.subscription?.status || 'active';
    return plan === 'basic' || status !== 'active';
  };

  const isPlaceSeeker = (): boolean => {
    if (!user) return false;
    const searchType = user.profileData?.apartment_search_type;
    return searchType === 'solo' || searchType === 'with_partner' || searchType === 'have_group' || searchType === 'entire_apartment';
  };

  const canViewListing = (): { canView: boolean; remaining: number; limit: number; message?: string } => {
    if (!user) return { canView: false, remaining: 0, limit: 0, message: 'Not logged in' };

    const plan = betaPlan(user.subscription?.plan || 'basic');
    if (plan === 'plus' || plan === 'elite' || isPlaceSeeker()) {
      return { canView: true, remaining: Infinity, limit: Infinity };
    }

    const now = new Date();
    const lastReset = user.listingViewData?.lastViewReset
      ? new Date(user.listingViewData.lastViewReset)
      : null;

    let viewsUsed = user.listingViewData?.viewsToday || 0;
    if (!lastReset || !isSameDay(lastReset, now)) {
      viewsUsed = 0;
    }

    const limit = 10;
    const remaining = Math.max(0, limit - viewsUsed);

    if (remaining > 0) {
      return { canView: true, remaining, limit };
    }

    return {
      canView: false,
      remaining: 0,
      limit,
      message: `You've reached your daily listing view limit (${limit}/${limit}). Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.`,
    };
  };

  const useListingView = async (): Promise<void> => {
    if (!user) return;

    const plan = betaPlan(user.subscription?.plan || 'basic');
    if (plan === 'plus' || plan === 'elite' || isPlaceSeeker()) return;

    const now = new Date();
    const lastReset = user.listingViewData?.lastViewReset
      ? new Date(user.listingViewData.lastViewReset)
      : null;

    let viewsUsed = user.listingViewData?.viewsToday || 0;
    if (!lastReset || !isSameDay(lastReset, now)) {
      viewsUsed = 0;
    }

    const updatedUser: User = {
      ...user,
      listingViewData: {
        viewsToday: viewsUsed + 1,
        lastViewReset: now,
      },
    };

    await StorageService.setCurrentUser(updatedUser);
    await StorageService.addOrUpdateUser(updatedUser);
    setUser(updatedUser);
  };

  // CTO-55 (Dec 14 2026): renters have no visible "I'm Interested" cap and no paid way around one. The server keeps a
  // hidden anti-spam limit (draft 182) and the send path shows a generic line if it is ever hit.
  const canSendInterest = async (): Promise<{ canSend: boolean; remaining: number; reason?: string }> => {
    if (!user) return { canSend: false, remaining: 0, reason: 'Not logged in' };
    return { canSend: true, remaining: -1 };
  };

  // Super Interests: the balance lives on the server (draft 75 super_interest_balances, read via get_my_super_interest_balance).
  // Dec 14-15 2026 pricing: Free 0/month, Plus 2/month, Elite 5/month; monthly reset, no rollover; bought packs are paid credits that never expire.
  // These helpers only mirror the server for display. Sending always goes through send_super_interest.
  const [superInterestServerBalance, setSuperInterestServerBalance] = useState<SuperInterestBalance | null>(null);
  const refreshSuperInterestBalance = useCallback(async (): Promise<SuperInterestBalance | null> => {
    if (!user?.id) { setSuperInterestServerBalance(null); return null; }
    const b = await getMySuperInterestBalance();
    setSuperInterestServerBalance(b);
    return b;
  }, [user?.id]);
  useEffect(() => { refreshSuperInterestBalance(); }, [refreshSuperInterestBalance]);

  const serverSuperInterestRemaining = (b: SuperInterestBalance): number =>
    b.unlimited ? 999 : (b.freeRemaining ?? 0) + b.paidCredits;

  const canSendSuperInterest = (): { canSend: boolean; remaining: number; reason?: string } => {
    if (!user) return { canSend: false, remaining: 0, reason: 'Not logged in' };
    const b = superInterestServerBalance;
    if (!b) {
      // Balance not loaded (or drafts not applied yet): let the server decide when the renter sends.
      return { canSend: true, remaining: 0 };
    }
    const remaining = serverSuperInterestRemaining(b);
    if (remaining <= 0) {
      return { canSend: false, remaining: 0, reason: 'No Super Interests left. Buy a Super Interest pack or upgrade to Plus.' };
    }
    return { canSend: true, remaining };
  };

  const getSuperInterestCount = (): number => {
    if (!user || !superInterestServerBalance) return 0;
    return serverSuperInterestRemaining(superInterestServerBalance);
  };

  /**
   * @deprecated Super Interest credits are spent by the server when a Super Interest is sent
   * (send_super_interest). This no longer changes any stored balance; it only refreshes the server balance.
   */
  const useSuperInterestCredit = async (): Promise<void> => {
    await refreshSuperInterestBalance();
  };

  const canSendColdMessage = async (): Promise<{ canSend: boolean; remaining: number; reason?: string }> => {
    if (!user) return { canSend: false, remaining: 0, reason: 'Not logged in' };
    const plan = user.subscription?.plan || 'basic';
    const baseLimit = getDailyColdMessageLimit(plan);
    const limit = (plan === 'basic' && isPlaceSeeker()) ? 10 : baseLimit;
    if (limit === Infinity) return { canSend: true, remaining: Infinity };
    const count = await getDailyColdMessageCount(user.id);
    const remaining = Math.max(0, limit - count);
    if (remaining <= 0) {
      return { canSend: false, remaining: 0, reason: `You've used all ${limit} free messages for today. Resets at midnight.` };
    }
    return { canSend: true, remaining };
  };

  const useColdMessage = async (): Promise<void> => {
    if (!user) return;
    const now = new Date();
    let used = user.coldMessagesUsedThisMonth || 0;
    const resetDate = user.coldMessagesResetDate ? new Date(user.coldMessagesResetDate) : null;
    const today = now.toISOString().split('T')[0];
    const resetDay = resetDate ? resetDate.toISOString().split('T')[0] : null;
    if (!resetDay || resetDay !== today) {
      used = 0;
    }
    const updated = {
      ...user,
      coldMessagesUsedThisMonth: used + 1,
      coldMessagesResetDate: now.toISOString(),
    };
    await StorageService.setCurrentUser(updated);
    await StorageService.addOrUpdateUser(updated);
    setUser(updated);
  };

  const canAskPi = (mode: 'general' | 'listing_advisor' | 'price_analysis' | 'photo_analysis' | 'compatibility'): { canAsk: boolean; remaining: number; limit: number; message?: string } => {
    if (!user) return { canAsk: false, remaining: 0, limit: 0, message: 'Not logged in' };

    const plan = betaPlan(user.subscription?.plan || 'basic');

    if (plan === 'plus' || plan === 'elite') {
      return { canAsk: true, remaining: Infinity, limit: Infinity };
    }

    if (mode === 'general') {
      return { canAsk: true, remaining: Infinity, limit: Infinity };
    }

    if (mode === 'listing_advisor' || mode === 'price_analysis' || mode === 'photo_analysis') {
      if (!isPlaceSeeker()) {
        return { canAsk: false, remaining: 0, limit: 0, message: 'This feature is for apartment seekers.' };
      }

      const now = new Date();
      const lastReset = user.piAdvisorData?.lastResetDate
        ? new Date(user.piAdvisorData.lastResetDate)
        : null;

      let questionsUsed = user.piAdvisorData?.questionsToday || 0;
      if (!lastReset || !isSameDay(lastReset, now)) {
        questionsUsed = 0;
      }

      const DAILY_LIMIT = 10;
      const remaining = Math.max(0, DAILY_LIMIT - questionsUsed);

      if (remaining > 0) {
        return { canAsk: true, remaining, limit: DAILY_LIMIT };
      }

      return {
        canAsk: false,
        remaining: 0,
        limit: DAILY_LIMIT,
        message: "You've used your 10 daily Pi questions. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99. You can also check back tomorrow.",
      };
    }

    if (mode === 'compatibility') {
      if (isPlaceSeeker()) {
        return { canAsk: false, remaining: 0, limit: 0 };
      }

      const now = new Date();
      const lastReset = user.piMatchingData?.lastResetDate
        ? new Date(user.piMatchingData.lastResetDate)
        : null;

      let matchesUsed = user.piMatchingData?.matchesToday || 0;
      if (!lastReset || !isSameDay(lastReset, now)) {
        matchesUsed = 0;
      }

      const DAILY_LIMIT = 3;
      const remaining = Math.max(0, DAILY_LIMIT - matchesUsed);

      if (remaining > 0) {
        return { canAsk: true, remaining, limit: DAILY_LIMIT };
      }

      return {
        canAsk: false,
        remaining: 0,
        limit: DAILY_LIMIT,
        message: "You've used your 3 daily compatibility checks. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.",
      };
    }

    return { canAsk: false, remaining: 0, limit: 0 };
  };

  const incrementPiUsage = async (mode: 'listing_advisor' | 'price_analysis' | 'photo_analysis' | 'compatibility') => {
    if (!user) return;
    const now = new Date();

    if (mode === 'listing_advisor' || mode === 'price_analysis' || mode === 'photo_analysis') {
      const lastReset = user.piAdvisorData?.lastResetDate
        ? new Date(user.piAdvisorData.lastResetDate)
        : null;

      let questionsToday = user.piAdvisorData?.questionsToday || 0;
      if (!lastReset || !isSameDay(lastReset, now)) {
        questionsToday = 0;
      }

      const updatedData = {
        questionsToday: questionsToday + 1,
        lastResetDate: now.toISOString(),
      };

      const updated = { ...user, piAdvisorData: updatedData };
      await StorageService.setCurrentUser(updated);
      await StorageService.addOrUpdateUser(updated);
      setUser(updated);
    }

    if (mode === 'compatibility') {
      const lastReset = user.piMatchingData?.lastResetDate
        ? new Date(user.piMatchingData.lastResetDate)
        : null;

      let matchesToday = user.piMatchingData?.matchesToday || 0;
      if (!lastReset || !isSameDay(lastReset, now)) {
        matchesToday = 0;
      }

      const updatedData = {
        matchesToday: matchesToday + 1,
        lastResetDate: now.toISOString(),
      };

      const updated = { ...user, piMatchingData: updatedData };
      await StorageService.setCurrentUser(updated);
      await StorageService.addOrUpdateUser(updated);
      setUser(updated);
    }
  };

  const getHostPlan = (): string => {
    const plan = user?.hostSubscription?.plan;
    return plan || 'free';
  };

  const upgradeHostPlan = async (plan: string, billingCycle: 'monthly' | '3month' | 'annual' = 'monthly') => {
    if (!user) return;
    const expiresAt = getExpiryForCycle(billingCycle);
    // Canonical prices (pricing.ts); the old literal table (19.99/49.99/99, agent 79/149/249, company 199/399) was stale.
    const amount = billingCycle === 'annual' ? annualDollars(plan) : billingCycle === '3month' ? Math.round(monthlyDollars(plan) * 300) / 100 : monthlyDollars(plan);
    const prevHistory = user.hostSubscription?.billingHistory || [];
    const basePlan = plan.replace(/^(agent_|company_)/, '');
    const isAgentPlan = plan.startsWith('agent_');
    const isCompanyPlan = plan.startsWith('company_');
    const updated: User = {
      ...user,
      hostSubscription: {
        ...user.hostSubscription,
        plan,
        status: 'active' as const,
        expiresAt,
        scheduledPlan: undefined,
        scheduledChangeDate: undefined,
        billingCycle,
        inquiryResponsesUsed: user.hostSubscription?.inquiryResponsesUsed || 0,
        lastInquiryResetDate: user.hostSubscription?.lastInquiryResetDate || new Date().toISOString(),
        billingHistory: [
          { date: new Date().toISOString(), amount, description: `${plan.charAt(0).toUpperCase() + plan.slice(1)} Plan - ${billingCycle === '3month' ? '3-Month' : billingCycle.charAt(0).toUpperCase() + billingCycle.slice(1)}` },
          ...prevHistory.slice(0, 2),
        ],
      },
      ...(isAgentPlan || user.hostType === 'agent' ? { agentPlan: basePlan } : {}),
      ...(isCompanyPlan || user.hostType === 'company' ? { companyPlan: basePlan } : {}),
    };
    await StorageService.setCurrentUser(updated);
    await StorageService.addOrUpdateUser(updated);
    setUser(updated);

    // public.subscriptions / users.agent_plan are written by the payment webhook (apply_provider_subscription), not the browser.
  };

  const downgradeHostPlan = async (plan: string) => {
    if (!user) return;
    const changeDate = user.hostSubscription?.expiresAt || new Date().toISOString();
    const updated = {
      ...user,
      hostSubscription: {
        ...user.hostSubscription,
        plan: user.hostSubscription?.plan || 'free' as const,
        status: 'active' as const,
        scheduledPlan: plan,
        scheduledChangeDate: changeDate,
        billingCycle: user.hostSubscription?.billingCycle || 'monthly' as const,
        inquiryResponsesUsed: user.hostSubscription?.inquiryResponsesUsed || 0,
        lastInquiryResetDate: user.hostSubscription?.lastInquiryResetDate || new Date().toISOString(),
      },
    };
    await StorageService.setCurrentUser(updated);
    await StorageService.addOrUpdateUser(updated);
    setUser(updated);
  };

  const canAddListing = (currentCount: number): { allowed: boolean; limit: number; reason?: string } => {
    if (user?.hostType === 'agent') {
      const subPlan = user.hostSubscription?.plan;
      const resolvedAgentPlan = subPlan?.startsWith('agent_') ? subPlan.replace('agent_', '') : undefined;
      const agPlan = (user.agentPlan || resolvedAgentPlan || 'pay_per_use') as AgentPlan;
      const agentLimits = getAgentPlanLimits(agPlan);
      const limit = agentLimits.listingLimit;
      if (limit === -1) return { allowed: true, limit: -1 };
      if (currentCount >= limit) {
        return { allowed: false, limit, reason: getAgentListingLimitMessage(agPlan) };
      }
      return { allowed: true, limit };
    }
    const hostPlan = getHostPlan();
    const planLimitsMap: Record<string, number> = {
      free: 1, none: 1, starter: 5, pro: -1, business: -1,
      agent_starter: 10, agent_pro: 30, agent_business: -1,
      company_starter: 25, company_pro: 100, company_enterprise: -1,
    };
    const limit = planLimitsMap[hostPlan] ?? 1;
    if (limit === -1) {
      return { allowed: true, limit: -1 };
    }
    if (currentCount >= limit) {
      const planLabel = hostPlan === 'free' || hostPlan === 'none' ? 'Free' : hostPlan.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      return { allowed: false, limit, reason: `Your ${planLabel} plan allows up to ${limit} active listing${limit > 1 ? 's' : ''}. Upgrade to add more listings.` };
    }
    return { allowed: true, limit };
  };

  const canRespondToInquiry = async (): Promise<{ allowed: boolean; remaining: number; limit: number; reason?: string }> => {
    if (!user) return { allowed: false, remaining: 0, limit: 0, reason: 'Not logged in' };
    const hostPlan = getHostPlan();
    if (['pro', 'business', 'agent_pro', 'agent_business', 'company_pro', 'company_enterprise'].includes(hostPlan)) return { allowed: true, remaining: -1, limit: -1 };
    const starterLimit = (hostPlan === 'agent_starter' || hostPlan === 'company_starter') ? 20 : 5;
    const used = user.hostSubscription?.inquiryResponsesUsed || 0;
    const lastReset = user.hostSubscription?.lastInquiryResetDate;
    const now = new Date();
    if (lastReset) {
      const resetDate = new Date(lastReset);
      if (now.getMonth() !== resetDate.getMonth() || now.getFullYear() !== resetDate.getFullYear()) {
        const updated = {
          ...user,
          hostSubscription: { ...user.hostSubscription, plan: user.hostSubscription?.plan || 'free' as const, status: 'active' as const, inquiryResponsesUsed: 0, lastInquiryResetDate: now.toISOString(), billingCycle: user.hostSubscription?.billingCycle || 'monthly' as const },
        };
        await StorageService.setCurrentUser(updated);
        await StorageService.addOrUpdateUser(updated);
        setUser(updated);
        return { allowed: true, remaining: starterLimit, limit: starterLimit };
      }
    }
    const remaining = Math.max(0, starterLimit - used);
    if (remaining <= 0) return { allowed: false, remaining: 0, limit: starterLimit, reason: `Your plan allows ${starterLimit} inquiry responses per month. Upgrade for more.` };
    return { allowed: true, remaining, limit: starterLimit };
  };

  const useInquiryResponse = async () => {
    if (!user) return;
    const used = (user.hostSubscription?.inquiryResponsesUsed || 0) + 1;
    const updated = {
      ...user,
      hostSubscription: {
        ...user.hostSubscription,
        plan: user.hostSubscription?.plan || 'free' as const,
        status: user.hostSubscription?.status || 'active' as const,
        inquiryResponsesUsed: used,
        lastInquiryResetDate: user.hostSubscription?.lastInquiryResetDate || new Date().toISOString(),
        billingCycle: user.hostSubscription?.billingCycle || 'monthly' as const,
      },
    };
    await StorageService.setCurrentUser(updated);
    await StorageService.addOrUpdateUser(updated);
    setUser(updated);
  };

  // Listing boosts are bought from a listing's Boost screen (Stripe Checkout on the web, credits via the
  // activate_listing_boost RPC). This used to "boost" locally (half a day) with no payment.
  const purchaseListingBoost = async (_propertyId: string): Promise<{ success: boolean; message: string }> => {
    if (!user) return { success: false, message: 'Not logged in' };
    return { success: false, message: "Open the listing's Boost screen to boost it." };
  };

  // Profile audit P0-6 (Wave 1): the paid Host Verification Badge was fake (client flag, no payment, no ID check). Not for sale.
  const acceptTerms = async (version: string, piChatLearning: boolean, piAiSummaryAllowed?: boolean | null): Promise<void> => {
    if (!user) throw new Error('Not signed in');
    const { recordTermsAcceptance } = await import('../services/termsAcceptanceService');
    const result = await recordTermsAcceptance(version, piChatLearning, piAiSummaryAllowed);
    const at = typeof result.data === 'string' ? result.data : new Date().toISOString();
    const consentPatch = result.recordedAiSummary
      ? { termsAcceptedAt: at, termsVersion: version, piChatLearningOptIn: result.piChatLearning, piAiSummaryAllowed: result.aiSummaryAllowed, piLearningEnabled: true }
      : { termsAcceptedAt: at, termsVersion: version, piChatLearningOptIn: result.piChatLearning };
    setUser((curr) => (curr && curr.id === user.id ? { ...curr, ...consentPatch } : curr));
    try {
      const stored = await StorageService.getCurrentUser();
      if (stored && stored.id === user.id) await StorageService.setCurrentUser({ ...stored, ...consentPatch });
    } catch { /* in-memory state is already updated */ }
  };

  const purchaseHostVerification = async (): Promise<{ success: boolean; message: string }> => {
    return { success: false, message: 'The host verification badge is not available.' };
  };

  /**
   * Buying Super Interests happens through Stripe Checkout on the web (WebProfileBoost: Super Interest packs,
   * purchaseType 'super_interest_pack'). Credits are added by the Stripe webhook on the server. This browser-storage
   * purchase is removed.
   */
  const purchaseSuperInterest = async (): Promise<{ success: boolean; message: string }> => {
    return { success: false, message: 'Super Interest packs are not available in the app yet. The free plan includes 0 Super Interests a month.' };
  };

  const hostType = user?.hostType as 'individual' | 'agent' | 'company' | null | undefined;
  const hasCompletedHostOnboarding = user?.hasCompletedHostOnboarding ?? false;
  const canSwitchMode = (
    user?.role === 'host'
    || user?.activeMode === 'host'
    || hostType === 'individual'
    || !!user?.hostTypeLockedAt
    || hasCompletedHostOnboarding
  )
    && (hostType === 'individual' || hostType === null || hostType === undefined)
    && hostType !== 'agent'
    && hostType !== 'company';
  const isFirstTimeHost = !hasCompletedHostOnboarding && hostType !== 'agent' && hostType !== 'company' && user?.role !== 'host';
  const effectiveMode: 'renter' | 'host' =
    hostType === 'agent' || hostType === 'company'
      ? 'host'
      : (user?.activeMode || (user?.role === 'host' ? 'host' : 'renter'));

  const switchMode = async (mode: 'renter' | 'host') => {
    if (!canSwitchMode || !user) return;

    await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, mode);
    const shouldSyncRole = hostType !== 'agent' && hostType !== 'company';
    const updated = {
      ...user,
      activeMode: mode as 'renter' | 'host',
      ...(shouldSyncRole ? { role: mode } : {}),
    };

    if (mode === 'renter') {
      const hostPlan = user.hostSubscription?.plan || 'free';
      let renterPlan: 'basic' | 'plus' | 'elite' = 'basic';
      if (hostPlan === 'starter') renterPlan = 'plus';
      else if (hostPlan === 'pro' || hostPlan === 'business') renterPlan = 'elite';

      const currentRenterPlan = user.subscription?.plan || 'basic';
      const planRank = { basic: 0, plus: 1, elite: 2 };
      if (planRank[renterPlan] > planRank[currentRenterPlan as keyof typeof planRank] || 0) {
        updated.subscription = {
          ...updated.subscription,
          plan: renterPlan,
          status: 'active' as const,
          expiresAt: user.hostSubscription?.expiresAt,
          billingCycle: user.hostSubscription?.billingCycle,
        };
      }
    } else if (mode === 'host') {
      const renterPlan = user.subscription?.plan || 'basic';
      let hostPlan: 'free' | 'starter' = 'free';
      if (renterPlan === 'plus' || renterPlan === 'elite') hostPlan = 'starter';

      const currentHostPlan = user.hostSubscription?.plan || 'free';
      const hostRank = { free: 0, starter: 1, pro: 2, business: 3 };
      if (hostRank[hostPlan] > (hostRank[currentHostPlan as keyof typeof hostRank] || 0)) {
        updated.hostSubscription = {
          ...updated.hostSubscription,
          plan: hostPlan,
          status: 'active' as const,
          expiresAt: user.subscription?.expiresAt,
          billingCycle: user.subscription?.billingCycle,
        };
      }
    }

    setUser(updated);
    StorageService.setCurrentUser(updated).then(() => StorageService.addOrUpdateUser(updated));

    if (isSupabaseConfigured) {
      supabase
        .from('profiles')
        .update({ active_mode: mode })
        .eq('user_id', user.id)
        .then(({ error }) => {
          if (error) console.error('[switchMode] Supabase error:', error);
        })
        .catch(createErrorHandler('AuthContext', 'switchMode'));
      if (shouldSyncRole) {
        import('../services/accountSetupService')
          .then(({ setMyHostSetup }) => setMyHostSetup({ role: mode }))
          .catch(createErrorHandler('AuthContext', 'switchMode.setMyHostSetup'));
      }
    }
  };

  function getTeamSeatLimitForPlan(plan: string): number {
    switch (plan) {
      case 'company_enterprise':
      case 'business': return Infinity;
      case 'company_pro':
      case 'pro': return 10;
      case 'company_starter':
      case 'starter': return 3;
      default: return 1;
    }
  }

  const getTeamSeatLimit = (): number => {
    const plan = user?.hostSubscription?.plan ?? 'free';
    return getTeamSeatLimitForPlan(plan);
  };

  const getTeamMembers = async (): Promise<TeamMember[]> => {
    if (!user || user.hostType !== 'company') return [];
    if (isSupabaseConfigured) {
      try {
        const queryPromise = supabase
          .from('team_members')
          .select('id, company_id, member_id, email, full_name, role, status, invited_at, joined_at, agent_license_number, agent_specialties, created_at')
          .eq('company_id', user.id)
          .neq('status', 'removed')
          .order('created_at', { ascending: true });
        const timeoutPromise = new Promise<{ data: null; error: { message: string } }>((resolve) =>
          setTimeout(() => resolve({ data: null, error: { message: 'Supabase query timed out' } }), 8000)
        );
        const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
        if (error) {
          console.warn('[AuthContext] Supabase team_members query failed:', error.message);
        } else if (data && data.length > 0) {
          return data.map((d: any) => ({
            id: d.id,
            companyUserId: d.company_id,
            memberUserId: d.member_id ?? undefined,
            email: d.email,
            fullName: d.full_name ?? undefined,
            role: d.role,
            status: d.status,
            invitedAt: d.invited_at,
            joinedAt: d.joined_at ?? undefined,
            agentLicenseNumber: d.agent_license_number ?? undefined,
            agentSpecialties: d.agent_specialties ?? undefined,
          }));
        } else if (data && data.length === 0) {
          return [];
        }
      } catch (e: any) {
        console.warn('[AuthContext] Supabase team_members error:', e?.message);
      }
    }
    try {
      const localData = await AsyncStorage.getItem(`@rhome/team_members_${user.id}`);
      if (localData) {
        const members = JSON.parse(localData);
        return members.map((m: { id: string; user_id: string; email: string; name: string; role: string; status?: string; invited_at?: string; joined_at?: string }) => ({
          id: m.id,
          companyUserId: user.id,
          memberUserId: m.user_id,
          email: m.email,
          fullName: m.name,
          role: m.role,
          status: m.status || 'active',
          invitedAt: m.invited_at || m.joined_at || new Date().toISOString(),
          joinedAt: m.joined_at,
        }));
      }
    } catch (e) {
      console.warn('[AuthContext] Failed to load local team members:', e);
    }
    return [];
  };

  const sendTeamInviteEmail = async (teamMemberId: string) => {
    if (!user || !isSupabaseConfigured) return;
    try {
      const { error } = await withTimeout(
    supabase.functions.invoke('send-team-invite', {
        body: { teamMemberId },
      }),
    30000,
    'send-team-invite'
  );
      if (error) console.warn('Team invite email error:', error);
    } catch (e) {
      console.warn('Team invite email failed (invite still saved):', e);
    }
  };

  const inviteTeamMember = async (email: string, name: string, role: 'admin' | 'member' | 'agent', agentLicenseNumber?: string): Promise<void> => {
    if (!user || user.hostType !== 'company') return;
    const members = await getTeamMembers();
    const seatLimit = getTeamSeatLimit();
    const totalSeats = members.length + 1;
    if (totalSeats >= seatLimit) {
      throw new Error(`Your plan allows up to ${seatLimit} seats (including the owner). Upgrade to add more.`);
    }
    const sanitizedEmail = email.trim().toLowerCase();
    if (isSupabaseConfigured) {
      const { data, error } = await supabase.from('team_members').insert({
        company_id: user.id,
        email: sanitizedEmail,
        full_name: name,
        role,
        status: 'pending',
        ...(role === 'agent' && agentLicenseNumber ? { agent_license_number: agentLicenseNumber } : {}),
      }).select('id').single();
      if (error) throw new Error(error.message);
      if (data?.id) {
        await sendTeamInviteEmail(data.id);
      }
    }
  };

  const resendTeamInvite = async (member: TeamMember): Promise<void> => {
    if (!user || user.hostType !== 'company') throw new Error('Only company accounts can resend invites.');
    if (member.status !== 'pending') throw new Error('Can only resend invites to pending members.');
    if (member.companyUserId !== user.id) throw new Error('You can only resend invites for your own team.');
    await sendTeamInviteEmail(member.id);
  };

  const removeTeamMember = async (memberId: string): Promise<void> => {
    if (!user) return;
    if (isSupabaseConfigured) {
      await supabase
        .from('team_members')
        .update({ status: 'removed' })
        .eq('id', memberId)
        .eq('company_id', user.id);
    }
  };

  const updateTeamMemberRole = async (memberId: string, role: 'admin' | 'member' | 'agent'): Promise<void> => {
    if (!user) return;
    if (isSupabaseConfigured) {
      await supabase
        .from('team_members')
        .update({ role })
        .eq('id', memberId)
        .eq('company_id', user.id);
    }
  };

  const completeHostOnboarding = async () => {
    if (!user) return;
    if (isSupabaseConfigured) {
      const { error } = await supabase
        .from('profiles')
        .update({
          has_completed_host_onboarding: true,
          active_mode: 'host',
        })
        .eq('user_id', user.id);
      if (error) {
        console.error('[completeHostOnboarding] Supabase error:', error);
      }
    }
    const updated = {
      ...user,
      hasCompletedHostOnboarding: true,
      activeMode: 'host' as 'renter' | 'host',
    };
    await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
    const hostBackup = {
      role: updated.role,
      hostType: updated.hostType || null,
      hasCompletedHostOnboarding: true,
      hostTypeLockedAt: updated.hostTypeLockedAt || null,
      activeMode: 'host',
    };
    await AsyncStorage.setItem(`@rhome/host_backup:${user.id}`, JSON.stringify(hostBackup));
    await StorageService.setCurrentUser(updated);
    await StorageService.addOrUpdateUser(updated);
    setUser(updated);
  };

  const teamRole: 'owner' | 'admin' | 'member' | null = user?.hostType === 'company' ? 'owner' : null;
  const canInviteMembers = teamRole === 'owner' || teamRole === 'admin';
  const canManageBilling = teamRole === 'owner';
  const canDeleteListings = teamRole === 'owner' || teamRole === 'admin';
  const canRespondToInquiries = teamRole !== null;

  const authValue = useMemo(() => ({
    user, isLoading, login, register, logout, abandonSignup, resetPassword,
    passwordRecoveryMode, clearPasswordRecovery, upgradeToPlus, upgradeToElite,
    downgradeToPlan, cancelSubscription, cancelSubscriptionAtPeriodEnd,
    reactivateSubscription, getSubscriptionDetails, updateUser, applyServerBirthday, applyLocalProfileData,
    blockUser: blockUserAction, unblockUser: unblockUserAction,
    reportUser: reportUserAction, isUserBlocked: isUserBlockedCheck,
    incrementMessageCount, canSendMessage, activateBoost, canBoost,
    checkAndUpdateBoostStatus, purchaseBoost, purchaseUndoPass, hasActiveUndoPass,
    getActiveChatLimit, canStartNewChat, incrementActiveChatCount,
    canRewind, useRewind, canSuperLike, useSuperLike,
    isBasicUser, isPlaceSeeker,
    canViewListing, useListingView, canSendInterest, canSendSuperInterest,
    useSuperInterestCredit, canSendColdMessage, useColdMessage,
    canAskPi, incrementPiUsage, getSuperInterestCount,
    upgradeHostPlan, downgradeHostPlan, getHostPlan,
    canAddListing, canRespondToInquiry, useInquiryResponse,
    purchaseListingBoost, purchaseHostVerification, acceptTerms, purchaseSuperInterest,
    superInterestServerBalance, refreshSuperInterestBalance,
    completeOnboardingStep, cancelHostSubscriptionAtPeriodEnd,
    reactivateHostSubscription, softDeleteAccount, recoverDeletedAccount,
    updateLastActive, activeMode: effectiveMode, canSwitchMode, isFirstTimeHost,
    switchMode, completeHostOnboarding, getTeamMembers, inviteTeamMember,
    resendTeamInvite, removeTeamMember, updateTeamMemberRole, getTeamSeatLimit,
    teamRole, canInviteMembers, canManageBilling, canDeleteListings,
    canRespondToInquiries, refreshSession: loadUserFromSupabase,
  }), [user, isLoading, effectiveMode, teamRole, canInviteMembers, canManageBilling, canDeleteListings, canRespondToInquiries, loadUserFromSupabase, applyLocalProfileData]);

  return (
    <AuthContext.Provider value={authValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
