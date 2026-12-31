import WebStreamlinedCreateGroupScreen from '../web/WebStreamlinedCreateGroupScreen';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, StyleSheet, Pressable, TextInput, ActivityIndicator, Switch, ScrollView, Platform,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Feather } from '../../components/VectorIcons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, Typography } from '../../constants/theme';
import { createGroup as createGroupSupabase, friendlyGroupCreateError, getMemberLimit, sendGroupInvites, GroupInviteInput, linkListingToGroup } from '../../services/groupService';
import { StorageService } from '../../utils/storage';
import { requireVerification } from '../../utils/verificationGating';
import { supabase } from '../../lib/supabase';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { GroupPropertySearchModal } from '../../components/GroupPropertySearchModal';
import { LinearGradient } from 'expo-linear-gradient';
import { AppHeader, HeaderActionButton } from '../../components/AppHeader';
import { GroupRenterPickerModal } from '../../components/GroupRenterPickerModal';
import { getGroupRenterCandidates, getDiscoverableGroupRenters } from '../../services/groupRenterCandidatesService';
import { inviteToGroup } from '../../services/groupInviteService';
import {
  loadCreateGroupDraft, saveCreateGroupDraft, clearCreateGroupDraft, isCreateGroupDraftMeaningful,
} from '../../utils/createGroupDraft';
import {
  initialSelection, splitSelectedByConnection, toggleSelection, type RenterCandidate,
} from '../../utils/streamlinedCreateGroup';

import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

interface InviteEntry {
  id: string;
  type: 'email' | 'phone';
  value: string;
  isCouple: boolean;
}

const LegacyCreateGroupScreen = ({navigation, route }: any) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { confirm, alert } = useConfirm();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    route.params?.preselectedListingId || null
  );
  const [selectedListing, setSelectedListing] = useState<any | null>(null);
  const [creating, setCreating] = useState(false);
  const [showPropertySearch, setShowPropertySearch] = useState(false);
  const [nameFocused, setNameFocused] = useState(false);
  const [descFocused, setDescFocused] = useState(false);
  const [matchedIsCouple, setMatchedIsCouple] = useState(false);

  const [invites, setInvites] = useState<InviteEntry[]>([]);
  const [newInviteType, setNewInviteType] = useState<'email' | 'phone'>('email');
  const [newInviteValue, setNewInviteValue] = useState('');
  const [newInviteCouple, setNewInviteCouple] = useState(false);
  const [inviteFocused, setInviteFocused] = useState(false);

  const matchedUserId = route.params?.matchedUserId;
  const matchedUserName = route.params?.matchedUserName;

  // In-place "Add renters from Rhome (optional)" picker (Dec 28 2026): never navigates away from Create Group.
  const [connectedRenters, setConnectedRenters] = useState<RenterCandidate[]>([]);
  const [discoverRenters, setDiscoverRenters] = useState<RenterCandidate[]>([]);
  const [loadingPicker, setLoadingPicker] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedRenters, setSelectedRenters] = useState<string[]>(() => initialSelection(matchedUserId));
  const [restoredRenters, setRestoredRenters] = useState<RenterCandidate[]>([]);
  const [draftRestored, setDraftRestored] = useState(false);
  const draftReady = useRef(false);
  const draftLoadedFor = useRef<string | null>(null);
  const createdRef = useRef(false);

  useEffect(() => {
    let alive = true;
    if (!user?.id) return;
    setLoadingPicker(true);
    Promise.all([
      getGroupRenterCandidates(user.id).catch(() => [] as RenterCandidate[]),
      getDiscoverableGroupRenters(user.id).catch(() => [] as RenterCandidate[]),
    ]).then(([a, b]) => { if (alive) { setConnectedRenters(a); setDiscoverRenters(b); } })
      .finally(() => { if (alive) setLoadingPicker(false); });
    return () => { alive = false; };
  }, [user?.id]);

  const knownRenters = useMemo(() => {
    const out: RenterCandidate[] = [];
    const seen = new Set<string>();
    for (const c of connectedRenters) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
    for (const c of discoverRenters) if (!seen.has(c.id)) { seen.add(c.id); out.push({ ...c, source: 'discover' }); }
    for (const c of restoredRenters) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); }
    if (matchedUserId && !seen.has(matchedUserId)) out.push({ id: matchedUserId, name: matchedUserName || 'Your match', photo: null, neighborhoods: [], source: 'match' });
    return out;
  }, [connectedRenters, discoverRenters, restoredRenters, matchedUserId, matchedUserName]);
  const renterSplit = useMemo(() => splitSelectedByConnection(selectedRenters, knownRenters), [selectedRenters, knownRenters]);
  const renterName = (id: string) => knownRenters.find((c) => c.id === id)?.name || 'Rhome renter';

  // Draft auto-save (AsyncStorage on iOS/Android, localStorage on web), keyed per user.
  useEffect(() => {
    let alive = true;
    const uid = user?.id;
    if (!uid || draftLoadedFor.current === uid) return;
    draftLoadedFor.current = uid;
    loadCreateGroupDraft(uid).then((d) => {
      if (!alive) return;
      if (d && isCreateGroupDraftMeaningful(d, initialSelection(matchedUserId))) {
        setName(d.name);
        setDescription(d.description);
        setSelectedRenters([...new Set([...initialSelection(matchedUserId), ...d.selected])]);
        setRestoredRenters(d.selectedRenters.map((r) => ({ id: r.id, name: r.name || 'Rhome renter', photo: null, neighborhoods: [], source: r.source })));
        if (d.external.length) setInvites(d.external.map((x) => ({ id: x.id, type: x.type, value: x.value, isCouple: false })));
        setDraftRestored(true);
      }
      draftReady.current = true;
    });
    return () => { alive = false; };
  }, [user?.id, matchedUserId]);

  useEffect(() => {
    if (!draftReady.current || !user?.id || createdRef.current) return;
    const d = {
      name, description, vibes: [], city: '', budgetMin: '', budgetMax: '', neighborhoods: [], neighborhoodText: '', moveIn: '',
      basicsTouched: false, size: 3 as const, sizeTouched: false, selected: selectedRenters,
      selectedRenters: selectedRenters.map((id) => { const c = knownRenters.find((k) => k.id === id); return { id, name: c?.name || '', source: c?.source || 'match' }; }),
      external: invites.map((i) => ({ id: i.id, value: i.value, type: i.type })), showExtras: false,
    };
    const t = setTimeout(() => {
      if (createdRef.current) return;
      if (isCreateGroupDraftMeaningful(d, initialSelection(matchedUserId))) saveCreateGroupDraft(user.id, d);
      else clearCreateGroupDraft(user.id);
    }, 300);
    return () => clearTimeout(t);
  }, [user?.id, name, description, selectedRenters, invites, knownRenters, matchedUserId]);

  const clearDraft = () => {
    clearCreateGroupDraft(user?.id);
    setDraftRestored(false);
    setName(''); setDescription(''); setInvites([]);
    setSelectedRenters(initialSelection(matchedUserId));
  };
  const canCreate = name.trim().length > 0;
  const memberLimit = getMemberLimit((user as any)?.subscription?.plan || 'basic', selectedListing?.bedrooms || null);

  const addInvite = () => {
    const val = newInviteValue.trim();
    if (!val) return;
    if (newInviteType === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return;
    if (invites.some(i => i.value === val)) return;
    setInvites(prev => [...prev, {
      id: `inv_${Date.now()}`,
      type: newInviteType,
      value: val,
      isCouple: newInviteCouple,
    }]);
    setNewInviteValue('');
    setNewInviteCouple(false);
  };

  const removeInvite = (id: string) => {
    setInvites(prev => prev.filter(i => i.id !== id));
  };

  const handleCreate = async () => {
    if (!user) return;

    if (!requireVerification(user.emailVerified, 'creating groups')) {
      await alert({ title: 'Email Verification Required', message: 'Please verify your email to create groups. Check your inbox for the verification link.', variant: 'warning' });
      return;
    }

    if (!name.trim()) {
      await alert({ title: 'Name Required', message: 'Please enter a name for your group.', variant: 'warning' });
      return;
    }

    setCreating(true);
    try {
      // CTO-67: no client 1-group upgrade gate; the server's create_group allows 5 active groups and says so.
      try {
        const group = await createGroupSupabase(user!.id, {
          name: name.trim(),
          description: description.trim() || undefined,
          listing_id: selectedListingId || undefined,
          // CTO-67: save the creator's city and budget so the group shows up in city-filtered Discover.
          city: (user as any)?.city || user?.profileData?.city || undefined,
          budget_min: (user?.profileData as any)?.budgetMin || undefined,
          budget_max: (user?.profileData as any)?.budgetMax || user?.profileData?.budget || undefined,
        });
        const problems: string[] = [];
        if (selectedListingId) {
          try { await linkListingToGroup(group.id, selectedListingId); }
          catch { problems.push('The listing could not be linked. You can link it from Group info.'); }
        }

        // Matches & chats get an instant in-app invite. Other Rhome renters can't (server only allows connected renters),
        // so tell the creator to share the invite link with them instead of calling the RPC and failing.
        if (matchedUserId && renterSplit.connected.includes(matchedUserId)) {
          // group-invites-1215: the person you started the group from gets an in-app invite (card in your chat + notification).
          try {
            await inviteToGroup(group.id, matchedUserId);
          } catch (e: any) {
            problems.push(`${matchedUserName || 'Your match'} could not be invited: ${e?.message || 'try again from Group info'}`);
          }
        }
        const toInvite = renterSplit.connected.filter((id) => id !== user!.id && id !== matchedUserId);
        for (const rid of toInvite) {
          try {
            await inviteToGroup(group.id, rid);
          } catch (e: any) {
            problems.push(`${renterName(rid)} could not be invited: ${e?.message || 'try again from Group info'}`);
          }
        }
        if (renterSplit.others.length) {
          problems.push(`${renterSplit.others.map(renterName).join(', ')} ${renterSplit.others.length === 1 ? "isn't" : "aren't"} a match or chat yet — share your invite link with them from the group.`);
        }
        createdRef.current = true;
        await clearCreateGroupDraft(user!.id);

        if (invites.length > 0) {
          try {
            const inviteInputs: GroupInviteInput[] = invites.map(inv => ({
              email: inv.type === 'email' ? inv.value : undefined,
              phone: inv.type === 'phone' ? inv.value : undefined,
              isCouple: inv.isCouple,
            }));
            await sendGroupInvites(group.id, inviteInputs);
          } catch (invErr) {
            console.warn('[CreateGroupScreen] Failed to send some invites:', invErr);
            problems.push('Some invites could not be sent.');
          }
        }

        if (problems.length) await alert({ title: 'Group created', message: problems.join(' '), variant: 'warning' });
        navigation.goBack();
      } catch (supaError: any) {
        // CTO-67: no fake local group and no fake "Group Created!". Show the server's reason (e.g. the 5-group limit).
        await alert({ title: 'Could not create the group', message: friendlyGroupCreateError(supaError), variant: 'warning' });
      }
    } catch (error) {
      console.error('Error creating group:', error);
      await alert({ title: 'Error', message: 'Failed to create group. Please try again.', variant: 'warning' });
    } finally {
      setCreating(false);
    }
  };

  const ScrollComponent = Platform.OS === 'web' ? ScrollView : KeyboardAwareScrollView;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        title="New Group"
        mode="back"
        role="renter"
        hideSeparator
        rightActions={
          creating ? (
            <ActivityIndicator size="small" color={ACCENT} />
          ) : (
            <HeaderActionButton
              label="Create"
              onPress={handleCreate}
              variant="primary"
              disabled={!canCreate}
            />
          )
        }
      />
      <ScrollComponent
        style={{ flex: 1 }}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >

      <View style={styles.heroSection}>
        <View style={styles.heroIconWrap}>
          <LinearGradient
            colors={['rgba(255,107,91,0.25)', 'rgba(255,107,91,0.08)']}
            style={styles.heroIconGradient}
          >
            <Feather name="users" size={28} color={ACCENT} />
          </LinearGradient>
        </View>
        <ThemedText style={styles.heroTitle}>Start your search together</ThemedText>
        <ThemedText style={styles.heroSubtitle}>
          Create a group to find roommates and browse listings as a team
        </ThemedText>
      </View>

      {matchedUserName ? (
        <View style={styles.matchBanner}>
          <View style={styles.matchAvatarPlaceholder}>
            <Feather name="user-plus" size={16} color={ACCENT} />
          </View>
          <View style={{ flex: 1 }}>
            <ThemedText style={styles.matchBannerTitle}>
              Starting with {matchedUserName}
            </ThemedText>
            <ThemedText style={styles.matchBannerSub}>
              They'll be added as the first member
            </ThemedText>
          </View>
          <Feather name="check-circle" size={18} color={ACCENT} />
        </View>
      ) : null}

      {matchedUserName ? (
        <Pressable
          style={[styles.coupleToggle, matchedIsCouple ? styles.coupleToggleActive : undefined]}
          onPress={() => setMatchedIsCouple(!matchedIsCouple)}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <Feather name="heart" size={16} color={matchedIsCouple ? '#ec4899' : theme.textSecondary} />
            <View>
              <ThemedText style={{ fontWeight: '600', fontSize: 14 }}>Adding as a couple?</ThemedText>
              <ThemedText style={{ color: theme.textSecondary, fontSize: 11, marginTop: 1 }}>
                Couples share 1 bedroom and count as 1 unit
              </ThemedText>
            </View>
          </View>
          <View style={[styles.coupleCheck, matchedIsCouple ? { backgroundColor: '#ec4899', borderColor: '#ec4899' } : { borderColor: theme.border }]}>
            {matchedIsCouple ? <Feather name="check" size={12} color={theme.text} /> : null}
          </View>
        </Pressable>
      ) : null}

      <View style={[styles.field, nameFocused && styles.fieldFocused]}>
        <View style={styles.labelRow}>
          <View style={styles.labelIcon}>
            <Feather name="edit-3" size={12} color={nameFocused ? ACCENT : theme.textFaint} />
          </View>
          <ThemedText style={[styles.label, nameFocused && { color: ACCENT }]}>GROUP NAME</ThemedText>
          <ThemedText style={styles.required}>Required</ThemedText>
        </View>
        <TextInput
          style={styles.input}
          placeholder="e.g. Looking for 2BR Downtown"
          placeholderTextColor={theme.textFaint}
          value={name}
          onChangeText={setName}
          maxLength={60}
          onFocus={() => setNameFocused(true)}
          onBlur={() => setNameFocused(false)}
        />
        <View style={styles.inputFooter}>
          <ThemedText style={styles.charCount}>{name.length}/60</ThemedText>
        </View>
      </View>

      <View style={[styles.field, descFocused && styles.fieldFocused]}>
        <View style={styles.labelRow}>
          <View style={styles.labelIcon}>
            <Feather name="align-left" size={12} color={descFocused ? ACCENT : theme.textFaint} />
          </View>
          <ThemedText style={[styles.label, descFocused && { color: ACCENT }]}>DESCRIPTION</ThemedText>
          <ThemedText style={styles.optional}>Optional</ThemedText>
        </View>
        <TextInput
          style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
          placeholder="What is this group looking for?"
          placeholderTextColor={theme.textFaint}
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={200}
          onFocus={() => setDescFocused(true)}
          onBlur={() => setDescFocused(false)}
        />
        <View style={styles.inputFooter}>
          <ThemedText style={styles.charCount}>{description.length}/200</ThemedText>
        </View>
      </View>

      {draftRestored ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }} testID="create-group-draft-restored">
          <Feather name="rotate-ccw" size={13} color={theme.textMuted} />
          <ThemedText style={{ fontSize: 12, color: theme.textMuted, fontWeight: '700' }}>Draft restored</ThemedText>
          <Pressable onPress={clearDraft} hitSlop={8} testID="create-group-clear-draft"><ThemedText style={{ fontSize: 12, color: ACCENT, fontWeight: '700' }}>Clear draft</ThemedText></Pressable>
        </View>
      ) : null}

      <View style={styles.divider} />

      <View style={styles.sectionHeader}>
        <Feather name="users" size={15} color={theme.textMuted} />
        <ThemedText style={styles.sectionTitle}>Add renters from Rhome</ThemedText>
        <ThemedText style={styles.optional}>Optional</ThemedText>
      </View>
      <ThemedText style={styles.sectionHint}>
        Optional — create your group now and share your invite link right after. Matches and chats get an instant invite; for other Rhome renters, share your link.
      </ThemedText>
      {selectedRenters.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }} testID="create-group-selected-renters">
          {selectedRenters.map((id) => (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,107,91,0.14)' }}>
              <ThemedText style={{ fontSize: 12, fontWeight: '700' }}>{renterName(id)}{renterSplit.others.includes(id) ? ' · share link' : ''}</ThemedText>
              <Pressable onPress={() => setSelectedRenters((cur) => cur.filter((x) => x !== id))} hitSlop={6} accessibilityLabel={'Remove ' + renterName(id)}>
                <Feather name="x" size={13} color={theme.textMuted} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable
        style={styles.searchTrigger}
        onPress={() => setPickerOpen(true)}
        accessibilityRole="button"
        testID="create-group-browse-roommates"
      >
        <View style={styles.searchIconWrap}>
          <Feather name="user-plus" size={16} color={theme.textMuted} />
        </View>
        <ThemedText style={styles.searchTriggerText}>
          {selectedRenters.length ? `${selectedRenters.length} selected · browse more renters` : 'Browse Rhome renters'}
        </ThemedText>
        <Feather name="chevron-right" size={16} color={theme.textSecondary} />
      </Pressable>

      <View style={styles.divider} />

      <View style={styles.sectionHeader}>
        <Feather name="mail" size={15} color={theme.textMuted} />
        <ThemedText style={styles.sectionTitle}>Invite Your Crew</ThemedText>
        <ThemedText style={styles.optional}>Optional</ThemedText>
      </View>
      <ThemedText style={styles.sectionHint}>
        Add friends by email or phone number
      </ThemedText>

      <View style={styles.inviteTypeToggle}>
        <Pressable
          style={[styles.inviteTypeBtn, newInviteType === 'email' && styles.inviteTypeBtnActive]}
          onPress={() => setNewInviteType('email')}
        >
          <Feather name="mail" size={13} color={newInviteType === 'email' ? theme.text : theme.textMuted} />
          <ThemedText style={[styles.inviteTypeBtnText, newInviteType === 'email' && { color: theme.text }]}>Email</ThemedText>
        </Pressable>
        <Pressable
          style={[styles.inviteTypeBtn, newInviteType === 'phone' && styles.inviteTypeBtnActive]}
          onPress={() => setNewInviteType('phone')}
        >
          <Feather name="phone" size={13} color={newInviteType === 'phone' ? theme.text : theme.textMuted} />
          <ThemedText style={[styles.inviteTypeBtnText, newInviteType === 'phone' && { color: theme.text }]}>Phone</ThemedText>
        </Pressable>
      </View>

      <View style={[styles.inviteInputRow, inviteFocused && { borderColor: ACCENT }]}>
        <TextInput
          style={styles.inviteInput}
          placeholder={newInviteType === 'email' ? 'friend@email.com' : '+1 (555) 123-4567'}
          placeholderTextColor={theme.textFaint}
          value={newInviteValue}
          onChangeText={setNewInviteValue}
          keyboardType={newInviteType === 'email' ? 'email-address' : 'phone-pad'}
          autoCapitalize="none"
          onFocus={() => setInviteFocused(true)}
          onBlur={() => setInviteFocused(false)}
          onSubmitEditing={addInvite}
        />
        <Pressable style={styles.addInviteBtn} onPress={addInvite}>
          <Feather name="plus" size={16} color={ACCENT} />
        </Pressable>
      </View>

      <Pressable
        style={[styles.inviteCoupleRow, newInviteCouple && { borderColor: '#ec4899' + '40' }]}
        onPress={() => setNewInviteCouple(!newInviteCouple)}
      >
        <Feather name="heart" size={13} color={newInviteCouple ? '#ec4899' : theme.textMuted} />
        <ThemedText style={{ color: newInviteCouple ? '#ec4899' : theme.textMuted, fontSize: 12, flex: 1 }}>
          Joining as a couple?
        </ThemedText>
        <View style={[styles.coupleCheck, newInviteCouple ? { backgroundColor: '#ec4899', borderColor: '#ec4899' } : { borderColor: theme.border }]}>
          {newInviteCouple ? <Feather name="check" size={10} color={theme.text} /> : null}
        </View>
      </Pressable>

      {invites.length > 0 ? (
        <View style={styles.inviteList}>
          {invites.map(inv => (
            <View key={inv.id} style={styles.inviteItem}>
              <Feather name={inv.type === 'email' ? 'mail' : 'phone'} size={13} color={theme.textMuted} />
              <ThemedText style={styles.inviteItemText} numberOfLines={1}>{inv.value}</ThemedText>
              {inv.isCouple ? (
                <View style={styles.inviteCoupleBadge}>
                  <Feather name="heart" size={8} color="#ec4899" />
                  <ThemedText style={{ color: '#ec4899', fontSize: 9 }}>Couple</ThemedText>
                </View>
              ) : null}
              <Pressable onPress={() => removeInvite(inv.id)} hitSlop={8}>
                <Feather name="x" size={14} color={theme.textMuted} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.divider} />

      <View style={styles.sectionHeader}>
        <Feather name="home" size={15} color={theme.textMuted} />
        <ThemedText style={styles.sectionTitle}>Link a Property</ThemedText>
        <ThemedText style={styles.optional}>Optional</ThemedText>
      </View>
      <ThemedText style={styles.sectionHint}>
        Pin a listing to the group so everyone can see the property details
      </ThemedText>

      {selectedListing ? (
        <Pressable
          style={styles.selectedListing}
          onPress={() => setShowPropertySearch(true)}
        >
          {selectedListing.photos?.[0] ? (
            <Image source={{ uri: selectedListing.photos[0] }} style={styles.selectedListingThumb} />
          ) : (
            <View style={[styles.selectedListingThumb, { backgroundColor: 'rgba(255,107,91,0.15)', alignItems: 'center', justifyContent: 'center' }]}>
              <Feather name="home" size={20} color={ACCENT} />
            </View>
          )}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <ThemedText style={styles.listingTitle} numberOfLines={1}>
              {selectedListing.title}
            </ThemedText>
            <ThemedText style={styles.listingAddress} numberOfLines={1}>
              {selectedListing.address}, {selectedListing.city}
            </ThemedText>
            <ThemedText style={styles.listingPrice}>
              ${selectedListing.rent?.toLocaleString()}/mo · {selectedListing.bedrooms} BR
            </ThemedText>
          </View>
          <Pressable
            onPress={() => { setSelectedListing(null); setSelectedListingId(null); }}
            hitSlop={8}
            style={styles.clearListingBtn}
          >
            <Feather name="x" size={14} color={theme.textMuted} />
          </Pressable>
        </Pressable>
      ) : (
        <Pressable
          style={styles.searchTrigger}
          onPress={() => setShowPropertySearch(true)}
        >
          <View style={styles.searchIconWrap}>
            <Feather name="search" size={16} color={theme.textMuted} />
          </View>
          <ThemedText style={styles.searchTriggerText}>
            Search for a listing to link...
          </ThemedText>
          <Feather name="chevron-right" size={16} color={theme.textSecondary} />
        </Pressable>
      )}

      <View style={styles.memberCapNote}>
        <View style={[styles.memberCapIconWrap, selectedListing?.bedrooms ? styles.memberCapIconActive : null]}>
          <Feather
            name="users"
            size={14}
            color={selectedListing?.bedrooms ? ACCENT : theme.textFaint}
          />
        </View>
        <View style={{ flex: 1 }}>
          <ThemedText style={[
            styles.memberCapLabel,
            { color: selectedListing?.bedrooms ? theme.text : theme.textMuted },
          ]}>
            {selectedListing?.bedrooms
              ? `Up to ${selectedListing.bedrooms + 1} members`
              : `Up to ${memberLimit} members`
            }
          </ThemedText>
          <ThemedText style={styles.memberCapSub}>
            {selectedListing?.bedrooms
              ? `Based on ${selectedListing.bedrooms} bedroom${selectedListing.bedrooms > 1 ? 's' : ''}`
              : 'Link a listing to adjust the limit'
            }
          </ThemedText>
        </View>
      </View>

      <Pressable
        style={[styles.createButton, !canCreate && styles.createButtonDisabled]}
        onPress={handleCreate}
        disabled={creating || !canCreate}
      >
        {creating ? (
          <ActivityIndicator size="small" color={theme.text} />
        ) : canCreate ? (
          <LinearGradient
            colors={[ACCENT, '#ff8a7a']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.createButtonGradient}
          >
            <Feather name="plus-circle" size={18} color={theme.text} />
            <ThemedText style={styles.createButtonText}>Create Group</ThemedText>
          </LinearGradient>
        ) : (
          <View style={styles.createButtonGradient}>
            <Feather name="plus-circle" size={18} color={theme.textFaint} />
            <ThemedText style={[styles.createButtonText, { color: theme.textFaint }]}>Create Group</ThemedText>
          </View>
        )}
      </Pressable>

      <GroupRenterPickerModal
        visible={pickerOpen}
        connected={connectedRenters}
        discoverable={discoverRenters.filter((d) => !connectedRenters.some((c) => c.id === d.id))}
        loading={loadingPicker}
        selected={selectedRenters}
        onToggle={(id) => setSelectedRenters((cur) => toggleSelection(cur, id))}
        onDone={() => setPickerOpen(false)}
      />

      <GroupPropertySearchModal
        visible={showPropertySearch}
        currentListingId={selectedListingId}
        memberCount={matchedUserId ? 2 : 1}
        onSelect={(listing) => {
          setSelectedListing(listing);
          setSelectedListingId(listing?.id || null);
          setShowPropertySearch(false);
        }}
        onClose={() => setShowPropertySearch(false)}
      />
      </ScrollComponent>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    paddingBottom: 60,
  },
  heroSection: {
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingTop: 8,
    paddingBottom: 28,
  },
  heroIconWrap: {
    marginBottom: 14,
  },
  heroIconGradient: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  heroSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 20,
  },
  matchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
  },
  matchAvatarPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,107,91,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  matchBannerTitle: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  matchBannerSub: {
    color: theme.textFaint,
    fontSize: 12,
    marginTop: 1,
  },
  coupleToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.surface2,
    backgroundColor: theme.borderFaint,
  },
  coupleToggleActive: {
    borderColor: 'rgba(236,72,153,0.3)',
    backgroundColor: 'rgba(236,72,153,0.06)',
  },
  coupleCheck: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: theme.borderFaint,
    borderColor: theme.surface2,
  },
  fieldFocused: {
    borderColor: 'rgba(255,107,91,0.35)',
    backgroundColor: 'rgba(255,107,91,0.03)',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 6,
  },
  labelIcon: {
    width: 20,
    height: 20,
    borderRadius: 6,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: theme.textFaint,
    flex: 1,
  },
  required: {
    fontSize: 10,
    fontWeight: '600',
    color: ACCENT,
    letterSpacing: 0.3,
  },
  optional: {
    fontSize: 10,
    fontWeight: '500',
    color: theme.textSecondary,
    letterSpacing: 0.3,
  },
  input: {
    fontSize: 16,
    color: theme.text,
    lineHeight: 22,
  },
  inputFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  charCount: {
    fontSize: 11,
    color: theme.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: theme.surface2,
    marginHorizontal: 20,
    marginTop: 6,
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 6,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    flex: 1,
  },
  sectionHint: {
    fontSize: 13,
    color: theme.textFaint,
    paddingHorizontal: 20,
    marginBottom: 14,
    lineHeight: 18,
  },
  selectedListing: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: ACCENT,
    backgroundColor: 'rgba(255,107,91,0.06)',
  },
  selectedListingThumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
  },
  listingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  listingAddress: {
    fontSize: 12,
    color: theme.textMuted,
    marginTop: 2,
  },
  listingPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
    marginTop: 3,
  },
  clearListingBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
    backgroundColor: theme.surface2,
  },
  searchTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginHorizontal: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.surface2,
    backgroundColor: theme.borderFaint,
  },
  searchIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchTriggerText: {
    flex: 1,
    marginLeft: 12,
    color: theme.textFaint,
    fontSize: 14,
  },
  memberCapNote: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    gap: 10,
  },
  memberCapIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberCapIconActive: {
    backgroundColor: 'rgba(255,107,91,0.12)',
  },
  memberCapLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  memberCapSub: {
    fontSize: 11,
    color: theme.textSecondary,
    marginTop: 1,
  },
  createButton: {
    marginHorizontal: 20,
    marginTop: 32,
    borderRadius: 28,
    overflow: 'hidden',
  },
  createButtonDisabled: {
    backgroundColor: theme.surface2,
    borderRadius: 28,
  },
  createButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  createButtonText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },
  inviteTypeToggle: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 4,
    gap: 8,
  },
  inviteTypeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  inviteTypeBtnActive: {
    borderColor: ACCENT,
    backgroundColor: 'rgba(255,107,91,0.1)',
  },
  inviteTypeBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textMuted,
  },
  inviteInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.surface3,
    backgroundColor: theme.surface1,
    paddingRight: 6,
  },
  inviteInput: {
    flex: 1,
    color: theme.text,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  addInviteBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,107,91,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteCoupleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  inviteList: {
    marginHorizontal: 20,
    marginTop: 10,
    gap: 6,
  },
  inviteItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  inviteItemText: {
    color: theme.text,
    fontSize: 13,
    flex: 1,
  },
  inviteCoupleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(236,72,153,0.12)',
  },
});

/** Batch 5: the shared renter-group screen on every platform. */
export function CreateGroupScreen(_props?: any) {
  return <WebStreamlinedCreateGroupScreen />;
}
