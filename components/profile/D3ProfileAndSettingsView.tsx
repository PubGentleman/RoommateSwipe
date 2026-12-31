import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Batch1ProfileBoostCard } from './Batch1ProfileBoostCard';
import { useAuth } from '../../contexts/AuthContext';
import { useProfileMedia } from '../../hooks/useProfileMedia';
import { getMyProfile } from '../../services/profileService';
import { ownNameParts, formatProfileLocation } from '../../utils/displayName';
import { completenessFromRows } from '../../utils/firstProfileWizard';
import { formatBudgetDisplay } from '../../utils/money';
import { parseLocalDate } from '../../utils/dateUtils';
import { useFocusEffect } from '@react-navigation/native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { SearchModeSwitcherPill } from '../SearchModeSwitcherPill';
import { B1, D3Button, D3Card, D3SkeletonCard, focusRingWeb } from '../d3/batch1Tokens';
import { D3SettingsCards, type SettingsSectionKey } from '../../screens/web/WebSettingsScreen';

type JumpChipKey = 'top' | SettingsSectionKey;

/**
 * Screen 1 — Merged "Profile & settings" (Renter & Host).
 * One shared D3 page architecture across mobile web (390/320), desktop web (1440), iOS, and Android.
 * Host views NEVER show renter age, birthday, occupation, zodiac, or gender.
 */
export function D3ProfileAndSettingsView({
  isHost,
  onNavigate,
  hostCounts,
  loading = false,
  footer,
}: {
  isHost: boolean;
  onNavigate: (webKey: string, nativeKey?: string, params?: any) => void;
  hostCounts?: { activeListings: number; openInquiries: number };
  loading?: boolean;
  /** Rendered inside the page scroll, after the settings cards (profile menu). */
  footer?: React.ReactNode;
}) {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<string, number>>({ top: 0 });
  const [activeChip, setActiveChip] = useState<JumpChipKey>('top');
  const [avatarErr, setAvatarErr] = useState(false);

  const { profile, photos } = useProfileMedia(user?.id);
  const [completionRows, setCompletionRows] = useState<{ user: any; profile: any } | null>(null);

  useEffect(() => {
    setAvatarErr(false);
  }, [photos[0]]);

  const refreshProfile = useCallback(() => {
    if (!user?.id || isHost) return;
    getMyProfile(user.id)
      .then((me: any) => {
        if (me) setCompletionRows({ user: me.user || null, profile: me.profile || null });
      })
      .catch(() => {});
  }, [user?.id, isHost]);
  useEffect(() => { refreshProfile(); }, [refreshProfile, photos.length]);
  useFocusEffect(useCallback(() => { refreshProfile(); }, [refreshProfile]));

  const own = ownNameParts(user);
  const first = own.first || (isHost ? 'Host' : 'Your');
  const last = own.last || (own.first ? '' : (isHost ? '' : 'Profile'));
  const fullName = [first, last].filter(Boolean).join(' ').trim();
  const initials = ((first[0] || '?') + (last[0] || '')).toUpperCase();

  const photoUrl = !avatarErr ? (photos[0] || (user as any)?.avatarUrl || (user as any)?.avatar_url || null) : null;
  const locationLine = formatProfileLocation(profile) || (isHost ? 'NYC' : 'New York, NY');

  const comp = !isHost && completionRows
    ? completenessFromRows(completionRows.user, completionRows.profile)
    : { percent: 20, missing: ['Sleep schedule', '2 more photos'] };
  const completionPct = Math.max(0, Math.min(100, (comp as any)?.pct ?? (comp as any)?.percent ?? 20));
  const missingList: string[] = Array.isArray((comp as any)?.missing) ? (comp as any).missing : [];

  const jumpChips: { key: JumpChipKey; label: string }[] = [
    { key: 'top', label: isHost ? 'Host account' : 'Profile' },
    { key: 'account', label: 'Account' },
    { key: 'notifications', label: 'Notifications' },
    { key: 'privacy', label: 'Privacy' },
    { key: 'plan', label: 'Plan' },
    { key: 'support', label: 'Support' },
  ];

  const scrollToSection = useCallback((key: JumpChipKey) => {
    setActiveChip(key);
    const y = sectionY.current[key] ?? 0;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  }, []);

  const handleRegisterSection = useCallback((key: SettingsSectionKey, y: number) => {
    sectionY.current[key] = y;
  }, []);

  const activeListings = hostCounts?.activeListings ?? 0;
  const openInquiries = hostCounts?.openInquiries ?? 0;

  const budgetText = formatBudgetDisplay({ min: profile?.budget_min, max: profile?.budget_max }) || 'Set monthly budget';
  const areasText = Array.isArray(profile?.preferred_neighborhoods) && profile.preferred_neighborhoods.length > 0
    ? profile.preferred_neighborhoods.slice(0, 4).join(', ')
    : 'Pick NYC neighborhoods';
  const moveInRaw = profile?.move_in_date;
  const moveInParsed = moveInRaw ? parseLocalDate(moveInRaw) : null;
  const moveInText = moveInParsed ? moveInParsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : (moveInRaw ? String(moveInRaw) : 'Flexible');
  const lifestyleChips: string[] = [
    profile?.sleep_schedule ? String(profile.sleep_schedule) : null,
    profile?.cleanliness ? String(profile.cleanliness) : null,
    profile?.pets_okay === false ? 'No pets' : profile?.has_pets ? 'Has pets' : null,
    profile?.smoking === 'no' ? 'Non-smoker' : null,
  ].filter(Boolean) as string[];

  const headerCard = (
    <D3Card testID="profile-header-card">
      <View style={s.headerTop}>
        {photoUrl ? (
          <Image
            source={{ uri: photoUrl }}
            style={s.avatarImg}
            onError={() => setAvatarErr(true)}
            accessibilityLabel={`${fullName} profile photo`}
          />
        ) : (
          <View style={s.avatarFallback} accessibilityLabel={`${fullName} initials`}>
            <Text style={s.avatarInitials}>{initials}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={s.nameRow}>
            <Text style={s.profileName} numberOfLines={1}>{fullName}</Text>
            <View style={s.rolePill}>
              <Text style={s.rolePillText}>{isHost ? 'Host' : 'Renter'}</Text>
            </View>
          </View>
          {isHost ? (
            <View style={{ alignSelf: 'stretch', minWidth: 0 }}>
              {user?.email ? (
                <Text
                  testID="profile-host-email"
                  style={[s.locationText, Platform.OS === 'web' ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', wordBreak: 'normal', overflowWrap: 'normal' } as any : null]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {user.email}
                </Text>
              ) : null}
              <Text testID="profile-host-location" style={s.locationText}>{locationLine}</Text>
            </View>
          ) : <Text style={s.locationText} numberOfLines={2}>{locationLine}</Text>}
        </View>
      </View>
      <View style={s.headerCtas}>
        <D3Button
          label="Edit profile"
          variant="outline"
          onPress={() => onNavigate('WebProfileQuestionnaire', 'ProfileQuestionnaire')}
          testID="profile-edit-cta"
        />
        <D3Button
          label={isHost ? 'My Listings' : 'Invite friends'}
          variant="outline"
          onPress={() => onNavigate(isHost ? 'WebMyListings' : 'WebInviteFriends', isHost ? 'Listings' : 'InviteFriends')}
          testID="profile-secondary-cta"
        />
      </View>
    </D3Card>
  );

  const renterMainCards = !isHost ? (
    <>
      {/* Profile completion */}
      {completionPct < 100 ? <D3Card testID="profile-completion-card">
        <View style={s.cardBetween}>
          <Text style={s.cardTitle}>Profile completion</Text>
          <Text style={s.pctText} testID="profile-completion-pct">{completionPct}%</Text>
        </View>
        <View style={s.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: completionPct }}>
          <View style={[s.progressFill, { width: `${completionPct}%` }]} />
        </View>
        {missingList.length > 0 ? (
          <Pressable
            onPress={() => onNavigate('WebProfileQuestionnaire', 'ProfileQuestionnaire')}
            accessibilityRole="link"
            style={s.missingLinkBtn}
          >
            <Text style={s.missingLink}>Still to add: {missingList.slice(0, 3).join(', ')} →</Text>
          </Pressable>
        ) : null}
        <View style={{ marginTop: 12 }}>
          <D3Button
            label="Finish your profile"
              onPress={() => onNavigate('WebProfileQuestionnaire', 'ProfileQuestionnaire')}
              testID="profile-finish-cta"
            />
          </View>
      </D3Card> : null}
      {/* Search mode */}
      <D3Card testID="profile-search-mode-card">
        <Text style={[s.cardTitle, { marginBottom: 10 }]}>Search mode</Text>
        <SearchModeSwitcherPill variant="card" d3 />
      </D3Card>

      {/* About & lifestyle */}
      <D3Card testID="profile-about-card">
        <View style={s.cardBetween}>
          <Text style={s.cardTitle}>About &amp; lifestyle</Text>
          <Pressable onPress={() => onNavigate('WebProfileQuestionnaire', 'ProfileQuestionnaire')} accessibilityRole="button" style={s.editLinkBtn}>
            <Text style={s.editLinkText}>Edit</Text>
          </Pressable>
        </View>
        <Text style={s.bioText}>
          {profile?.bio || 'Add a short note about your routine, neighborhood vibe, and what makes a great roommate.'}
        </Text>
        {lifestyleChips.length > 0 ? (
          <View style={s.chipRow}>
            {lifestyleChips.map((chip) => (
              <View key={chip} style={s.lifestyleChip}>
                <Text style={s.lifestyleChipText}>{chip}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </D3Card>
    </>
  ) : null;

  const renterRail = !isHost ? (
    <View style={{ gap: 16 }}>
      <D3Card testID="profile-looking-for-card">
        <Text style={[s.cardTitle, { marginBottom: 12 }]}>What I&apos;m looking for</Text>
        <View style={{ gap: 10 }}>
          <View>
            <Text style={s.metaLabel}>Budget</Text>
            <Text style={s.metaValue}>{budgetText}</Text>
          </View>
          <View>
            <Text style={s.metaLabel}>Neighborhoods</Text>
            <Text style={s.metaValue}>{areasText}</Text>
          </View>
          <View>
            <Text style={s.metaLabel}>Move-in</Text>
            <Text style={s.metaValue}>{moveInText}</Text>
          </View>
        </View>
        <D3Button
          label="Update preferences"
          variant="outline"
          onPress={() => onNavigate('WebApartmentPreferences', 'ApartmentPreferences')}
          style={{ marginTop: 14, width: '100%' }}
          testID="profile-update-prefs"
        />
      </D3Card>

      <Batch1ProfileBoostCard
        profileComplete={completionPct >= 100}
        onOpenBoost={() => onNavigate('WebProfileBoost', 'WebProfileBoost')}
        onInvite={() => onNavigate('WebInviteFriends', 'InviteFriends')}
        onFinishProfile={() => onNavigate('WebProfileQuestionnaire', 'ProfileQuestionnaire')}
      />
    </View>
  ) : null;

  const hostRail = isHost ? (
    <D3Card testID="profile-host-shortcuts-card">
      <Text style={[s.cardTitle, { marginBottom: 8 }]}>Host shortcuts</Text>
      {[
        { label: `My Listings (${activeListings} active)`, web: 'WebMyListings', native: 'Listings' },
        { label: `Inquiries (${openInquiries} open)`, web: 'WebHostInquiries', native: 'Inquiries' },
        { label: 'Listing performance', web: 'WebListingPerformance', native: 'ListingPerformance' },
        { label: 'Invite friends', web: 'WebInviteFriends', native: 'InviteFriends' },
      ].map((item, idx, arr) => (
        <Pressable
          key={item.web}
          onPress={() => onNavigate(item.web, item.native)}
          accessibilityRole="button"
          style={({ hovered, focused }: any) => [
            s.shortcutRow,
            idx < arr.length - 1 && s.rowHairline,
            hovered && { backgroundColor: B1.coralTint },
            focused && focusRingWeb,
          ]}
        >
          <Text style={s.shortcutText}>{item.label}</Text>
          <Feather name="chevron-right" size={18} color={B1.inkSecondary} />
        </Pressable>
      ))}
      <D3Button
        label={activeListings === 0 ? 'Create your first listing' : '+ Create new listing'}
        onPress={() => onNavigate('WebCreateListing', 'CreateEditListing')}
        style={{ marginTop: 14, width: '100%' }}
        testID="profile-host-create-listing"
      />
    </D3Card>
  ) : null;

  return (
    <ScrollView
      ref={scrollRef}
      style={s.page}
      contentContainerStyle={[s.pageContent, isDesktop && s.pageContentDesktop]}
      testID={isHost ? 'profile-settings-host' : 'profile-settings-renter'}
    >
      <View style={s.container}>
        {/* Page Header */}
        <View style={s.pageHeader}>
          <Text style={s.h1} accessibilityRole="header">Profile &amp; settings</Text>
          <Text style={s.subtitle}>
            {isHost
              ? 'Manage your host account, listings, and preferences.'
              : 'Manage your renter profile and account preferences.'}
          </Text>
        </View>

        {/* Horizontal Jump Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.jumpRow}
          accessibilityLabel="Profile sections"
          {...(Platform.OS === 'web' ? { role: 'navigation' } as any : {})}
        >
          {jumpChips.map((chip) => {
            const active = activeChip === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => scrollToSection(chip.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ focused }: any) => [
                  s.jumpChip,
                  active && s.jumpChipActive,
                  focused && focusRingWeb,
                ]}
              >
                <Text style={[s.jumpChipText, active && s.jumpChipTextActive]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Main 2-column (desktop) / single-column (mobile & native) layout */}
        {loading ? (
          <View style={{ gap: 16 }}>
            <D3SkeletonCard height={140} />
            <D3SkeletonCard height={220} />
            <D3SkeletonCard height={220} />
          </View>
        ) : (
          <View style={[s.columns, isDesktop && s.columnsDesktop]}>
            <View style={s.mainCol}>
              {headerCard}
              {!isDesktop && isHost ? hostRail : null}
              {renterMainCards}
              {!isDesktop && !isHost ? renterRail : null}
              <D3SettingsCards
                isHost={isHost}
                onNavigate={onNavigate}
                onSectionLayout={handleRegisterSection}
              />
            </View>
            {isDesktop ? (
              <View style={s.rightRail}>
                {isHost ? hostRail : renterRail}
              </View>
            ) : null}
          </View>
        )}
        {footer ? <View style={{ marginTop: 16 }}>{footer}</View> : null}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: B1.canvas,
  },
  pageContent: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 48,
  },
  pageContentDesktop: {
    paddingHorizontal: 28,
    paddingTop: 28,
  },
  container: {
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
    gap: 16,
  },
  pageHeader: {
    gap: 4,
  },
  h1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: B1.ink,
    letterSpacing: -0.4,
    fontFamily: B1.fontHeading,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  jumpRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  jumpChip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: B1.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpChipActive: {
    backgroundColor: B1.coralTint,
    borderColor: B1.coralTintBorder,
  },
  jumpChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  jumpChipTextActive: {
    color: B1.ink,
    fontWeight: '700',
  },
  columns: {
    gap: 16,
  },
  columnsDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
  },
  mainCol: {
    flex: 1,
    minWidth: 0,
    gap: 16,
  },
  rightRail: {
    width: 340,
    flexShrink: 0,
    gap: 16,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatarImg: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: B1.canvas,
  },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: B1.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 22,
    fontWeight: '800',
    color: B1.coralInk,
    fontFamily: B1.fontHeading,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  profileName: {
    fontSize: 20,
    fontWeight: '800',
    color: B1.ink,
    fontFamily: B1.fontHeading,
  },
  rolePill: {
    backgroundColor: B1.canvas,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: B1.border,
  },
  rolePillText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  locationText: {
    fontSize: 14,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  headerCtas: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 16,
  },
  cardBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: B1.ink,
    fontFamily: B1.fontHeading,
  },
  pctText: {
    fontSize: 15,
    fontWeight: '700',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: B1.progressUpcoming,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: B1.coral,
    borderRadius: 4,
  },
  missingLinkBtn: {
    marginTop: 10,
    minHeight: 36,
    justifyContent: 'center',
  },
  missingLink: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  editLinkBtn: {
    minHeight: 44,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  editLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  bioText: {
    fontSize: 14,
    lineHeight: 21,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  lifestyleChip: {
    backgroundColor: B1.canvas,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  lifestyleChipText: {
    fontSize: 14,
    fontWeight: '500',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  metaLabel: {
    fontSize: 14,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  metaValue: {
    fontSize: 15,
    fontWeight: '600',
    color: B1.ink,
    marginTop: 2,
    fontFamily: B1.fontBody,
  },
  boostInviteBtn: {
    marginTop: 10,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  rowHairline: {
    borderBottomWidth: 1,
    borderBottomColor: B1.hairline,
  },
  shortcutText: {
    fontSize: 15,
    fontWeight: '600',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
});
