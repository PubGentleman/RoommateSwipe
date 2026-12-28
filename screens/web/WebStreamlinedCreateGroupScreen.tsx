import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator, Image } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { createGroup, friendlyGroupCreateError, sendGroupInvites, GroupData } from '../../services/groupService';
import { inviteToGroup } from '../../services/groupInviteService';
import { getGroupRenterCandidates, getDiscoverableGroupRenters } from '../../services/groupRenterCandidatesService';
import { GroupRenterPickerModal } from '../../components/GroupRenterPickerModal';
import {
  loadCreateGroupDraft, saveCreateGroupDraft, clearCreateGroupDraft, isCreateGroupDraftMeaningful, type CreateGroupDraft,
} from '../../utils/createGroupDraft';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';
import { safeInitials } from '../../utils/displayName';
import {
  GROUP_SIZE_CHOICES, GROUP_VIBE_OPTIONS, budgetSummary, buildGroupDescription, candidateBudget, candidateNeighborhoods,
  createButtonLabel, dispatchGroupInvites, effectiveMaxMembers, filterCandidates, initialSelection, inviteResultMessage,
  mergePickerRenters, parseExternalInvite, parseNeighborhoodInput, prefillGroupBasics, resolveGroupName,
  splitSelectedByConnection, toggleSelection, withRouteRenter,
  type ExternalInvite, type GroupBasics, type GroupSizeChoice, type RenterCandidate,
} from '../../utils/streamlinedCreateGroup';

// D3 light palette, pinned (never follows OS dark mode).
const D = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  border: '#D8DCE3',
  hairline: '#E5E7EB',
  ink: '#111827',
  muted: '#4B5563',
  faint: '#6B7280',
  coral: '#FF5A4A',
  coralTint: '#FFE9E6',
  coralText: '#C62F28',
  inputBg: '#F8F9FA',
  inputBorder: '#CBD5E1',
  danger: '#B91C1C',
};

const NAME_MAX = 60;
const DESC_MAX = 300;
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;

export default function WebStreamlinedCreateGroupScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  // "Create a new group with {name}" from a 1:1 chat or a profile: that renter starts selected and gets an in-app invite.
  const matchedUserId: string | undefined = typeof route?.params?.matchedUserId === 'string' ? route.params.matchedUserId : undefined;
  const matchedUserName: string | undefined = typeof route?.params?.matchedUserName === 'string' ? route.params.matchedUserName : undefined;

  const [candidates, setCandidates] = useState<RenterCandidate[]>(() => withRouteRenter([], matchedUserId, matchedUserName));
  const [loadingRenters, setLoadingRenters] = useState(true);
  const [rentersError, setRentersError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>(() => initialSelection(matchedUserId));
  const [discoverable, setDiscoverable] = useState<RenterCandidate[]>([]);
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Renters restored from a draft keep their name/source even if they are not in a freshly loaded list.
  const [restoredRenters, setRestoredRenters] = useState<RenterCandidate[]>([]);
  const [draftRestored, setDraftRestored] = useState(false);
  const draftReady = useRef(false);
  const draftLoadedFor = useRef<string | null>(null);

  const [basics, setBasics] = useState<GroupBasics>(() => prefillGroupBasics(user));
  const basicsTouched = useRef(false);
  const [editingBasics, setEditingBasics] = useState(false);
  const [neighborhoodText, setNeighborhoodText] = useState(() => prefillGroupBasics(user).neighborhoods.join(', '));
  const [size, setSize] = useState<GroupSizeChoice>(3);
  const sizeTouched = useRef(false);
  const [name, setName] = useState('');
  const [showExtras, setShowExtras] = useState(false);
  const [description, setDescription] = useState('');
  const [vibes, setVibes] = useState<string[]>([]);

  const [showExternal, setShowExternal] = useState(false);
  const [externalInput, setExternalInput] = useState('');
  const [external, setExternal] = useState<ExternalInvite[]>([]);
  const [externalError, setExternalError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const creatingRef = useRef(false);
  const createdDoneRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Profile can arrive after first render: pre-fill until the renter edits the details.
  useEffect(() => {
    if (basicsTouched.current || !user) return;
    const b = prefillGroupBasics(user);
    setBasics(b);
    setNeighborhoodText(b.neighborhoods.join(', '));
  }, [user?.id, (user as any)?.profileData]);

  useEffect(() => {
    let alive = true;
    if (!user?.id) { setLoadingRenters(false); return; }
    setLoadingRenters(true);
    getGroupRenterCandidates(user.id)
      .then((list) => { if (alive) { setCandidates(withRouteRenter(list, matchedUserId, matchedUserName)); setRentersError(null); } })
      .catch((e: any) => { if (alive) setRentersError(e?.message || 'Could not load your matches'); })
      .finally(() => { if (alive) setLoadingRenters(false); });
    return () => { alive = false; };
  }, [user?.id, matchedUserId, matchedUserName]);

  // Other discoverable Rhome renters for the in-place picker.
  useEffect(() => {
    let alive = true;
    if (!user?.id) return;
    setLoadingDiscover(true);
    getDiscoverableGroupRenters(user.id)
      .then((list) => { if (alive) setDiscoverable(list); })
      .catch(() => { if (alive) setDiscoverable([]); })
      .finally(() => { if (alive) setLoadingDiscover(false); });
    return () => { alive = false; };
  }, [user?.id]);

  // Restore a saved draft once per user, before any auto-save runs.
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
        setVibes(d.vibes);
        setShowExtras(d.showExtras || !!d.description || d.vibes.length > 0);
        if (d.basicsTouched) {
          basicsTouched.current = true;
          setBasics({ city: d.city, budgetMin: d.budgetMin, budgetMax: d.budgetMax, neighborhoods: d.neighborhoods, moveIn: d.moveIn });
          setNeighborhoodText(d.neighborhoodText);
        }
        if (d.sizeTouched) { sizeTouched.current = true; setSize(d.size); }
        const sel = [...new Set([...initialSelection(matchedUserId), ...d.selected])];
        setSelected(sel);
        setRestoredRenters(d.selectedRenters.map((r) => ({ id: r.id, name: r.name || 'Rhome renter', photo: null, neighborhoods: [], source: r.source })));
        if (d.external.length) { setExternal(d.external); setShowExternal(true); }
        setDraftRestored(true);
      }
      draftReady.current = true;
    });
    return () => { alive = false; };
  }, [user?.id, matchedUserId]);

  const knownWithSources = useMemo(() => {
    const out: RenterCandidate[] = [];
    const seen = new Set<string>();
    for (const c of candidates) { if (!seen.has(c.id)) { seen.add(c.id); out.push(c); } }
    for (const c of discoverable) { if (!seen.has(c.id)) { seen.add(c.id); out.push({ ...c, source: 'discover' }); } }
    for (const c of restoredRenters) { if (!seen.has(c.id)) { seen.add(c.id); out.push(c); } }
    return out;
  }, [candidates, discoverable, restoredRenters]);
  const split = useMemo(() => splitSelectedByConnection(selected, knownWithSources), [selected, knownWithSources]);

  const currentDraft = (): CreateGroupDraft => ({
    name, description, vibes, city: basics.city, budgetMin: basics.budgetMin, budgetMax: basics.budgetMax,
    neighborhoods: editingBasics ? parseNeighborhoodInput(neighborhoodText) : basics.neighborhoods,
    neighborhoodText, moveIn: basics.moveIn, basicsTouched: basicsTouched.current, size, sizeTouched: sizeTouched.current,
    selected,
    selectedRenters: selected.map((id) => { const c = knownWithSources.find((k) => k.id === id); return { id, name: c?.name || '', source: c?.source || 'match' }; }),
    external, showExtras,
  });

  // Auto-save the draft whenever the form changes (after the restore attempt finished).
  useEffect(() => {
    if (!draftReady.current || !user?.id || creatingRef.current || createdDoneRef.current) return;
    const d = currentDraft();
    const t = setTimeout(() => {
      if (creatingRef.current || createdDoneRef.current) return;
      if (isCreateGroupDraftMeaningful(d, initialSelection(matchedUserId))) saveCreateGroupDraft(user.id, d);
      else clearCreateGroupDraft(user.id);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, name, description, vibes, basics, neighborhoodText, editingBasics, size, selected, external, showExtras, knownWithSources]);

  const clearDraft = () => {
    clearCreateGroupDraft(user?.id);
    setDraftRestored(false);
    setName(''); setDescription(''); setVibes([]); setShowExtras(false);
    basicsTouched.current = false;
    const b = prefillGroupBasics(user);
    setBasics(b); setNeighborhoodText(b.neighborhoods.join(', '));
    sizeTouched.current = false;
    setSelected(initialSelection(matchedUserId));
    setExternal([]); setExternalInput('');
  };

  // Grow the size to fit the creator plus everyone selected.
  useEffect(() => {
    if (sizeTouched.current) return;
    const need = selected.length + 1;
    setSize(need <= 2 ? 2 : need === 3 ? 3 : 4);
  }, [selected.length]);

  const visible = useMemo(() => filterCandidates(candidates, query), [candidates, query]);
  const nameOf = (id: string) => knownWithSources.find((c) => c.id === id)?.name || (id === matchedUserId ? matchedUserName : '') || 'your match';
  const previewName = resolveGroupName(name, basics, size);

  const back = () => {
    try { if (navigation.canGoBack()) navigation.goBack(); else navigation.navigate('WebGroups' as any); }
    catch { try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ } }
  };

  // Opens the in-place picker on top of this screen. Never navigates away, so nothing typed is lost.
  const openPicker = () => setPickerOpen(true);

  const updateBasics = (patch: Partial<GroupBasics>) => { basicsTouched.current = true; setBasics((b) => ({ ...b, ...patch })); };

  const addExternal = () => {
    const parsed = parseExternalInvite(externalInput);
    if (!parsed) { setExternalError('Enter a valid email or phone number'); return; }
    if (external.some((x) => x.value === parsed.value)) { setExternalError('Already added'); return; }
    setExternal((cur) => [...cur, { id: `${Date.now()}-${cur.length}`, ...parsed }]);
    setExternalInput('');
    setExternalError(null);
  };

  const onCreate = async () => {
    if (creatingRef.current) return;
    setError(null);
    if (!user) { notify('Please log in to create a group'); return; }
    const finalNeighborhoods = editingBasics ? parseNeighborhoodInput(neighborhoodText) : basics.neighborhoods;
    const groupName = resolveGroupName(name, { ...basics, neighborhoods: finalNeighborhoods }, size);
    const moveIn = basics.moveIn.trim();
    if (moveIn && !/^\d{4}-\d{2}-\d{2}$/.test(moveIn)) { setError('Use YYYY-MM-DD for the move-in date'); return; }
    creatingRef.current = true;
    setSaving(true);
    try {
      const numOrUndef = (s: string) => { const n = Number(String(s).replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? n : undefined; };
      const payload: GroupData = {
        name: groupName,
        description: buildGroupDescription(description, vibes, finalNeighborhoods),
        city: basics.city.trim() || undefined,
        budget_min: numOrUndef(basics.budgetMin),
        budget_max: numOrUndef(basics.budgetMax),
        move_in_date: moveIn || undefined,
        max_members: effectiveMaxMembers(size, selected.length),
        type: 'roommate' as any,
      };
      const created: any = await createGroup(user.id, payload);
      if (created?.id) {
        // Only matches & chats can receive an in-app invite (server rule). Other Rhome renters get the shareable link.
        const result = await dispatchGroupInvites(created.id, split.connected, external, { inviteToGroup, sendGroupInvites });
        createdDoneRef.current = true;
        await clearCreateGroupDraft(user.id);
        setDraftRestored(false);
        notify(inviteResultMessage(groupName, result, nameOf, split.others));
        navigation.navigate('WebMyGroup' as any, { groupId: created.id, newlyCreated: true });
      } else {
        createdDoneRef.current = true;
        await clearCreateGroupDraft(user.id);
        notify(`Created “${groupName}”`);
        navigation.navigate('WebGroups' as any);
      }
    } catch (e: any) {
      setError(friendlyGroupCreateError(e));
    } finally {
      creatingRef.current = false;
      setSaving(false);
    }
  };

  const cta = createButtonLabel(selected.length);

  return (
    <WebPage bg={D.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: D.canvas }} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Pressable onPress={back} style={s.backBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="arrow-left" size={16} color={D.muted} />
            <Text style={s.backText}>Back</Text>
          </Pressable>
        </View>
        <Text style={s.title}>Create a group</Text>
        <Text style={s.subtitle}>Confirm the basics and create your group. Adding renters is optional — you'll get a shareable invite link right after.</Text>

        {draftRestored ? (
          <View style={s.draftBanner} testID="create-group-draft-restored">
            <Feather name="rotate-ccw" size={14} color={D.muted} />
            <Text style={s.draftText}>Draft restored</Text>
            <Pressable onPress={clearDraft} accessibilityRole="button" testID="create-group-clear-draft" hitSlop={8}>
              <Text style={s.linkText}>Clear draft</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Section 1: renters on Rhome */}
        <View style={s.card} testID="create-group-renters">
          <View style={s.sectionHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.sectionTitle}>Add renters from Rhome <Text style={s.optional}>(optional)</Text></Text>
              <Text style={s.sectionHint}>Optional — create your group now and share your invite link right after. Or pick matches, chats, and other Rhome renters here.</Text>
            </View>
            {selected.length ? (
              <View style={s.countPill}><Text style={s.countPillText}>{selected.length} selected</Text></View>
            ) : null}
          </View>

          {matchedUserId ? (
            <Text testID="new-group-starting-with" style={s.startingWith}>
              {`Starting with ${matchedUserName || 'your match'}. They'll get an invite when you create the group.`}
            </Text>
          ) : null}

          {candidates.length > 0 ? (
            <View style={s.searchRow}>
              <Feather name="search" size={15} color={D.faint} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search by name or neighborhood"
                placeholderTextColor={D.faint}
                style={[s.searchInput, noOutline]}
                testID="create-group-renter-search"
              />
            </View>
          ) : null}

          {loadingRenters ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}><ActivityIndicator color={D.coral} /></View>
          ) : candidates.length === 0 ? (
            <View style={s.empty} testID="create-group-no-renters">
              <Feather name="users" size={22} color={D.muted} />
              <Text style={s.emptyTitle}>{rentersError ? "Couldn't load your matches" : 'No roommate matches yet'}</Text>
              <Text style={s.emptyText}>No matches yet? Browse other Rhome renters right here, or create your group now and share your invite link.</Text>
              <Pressable onPress={openPicker} style={s.outlineBtn} accessibilityRole="button" testID="create-group-browse-roommates">
                <Text style={s.outlineBtnText}>Browse Rhome renters</Text>
              </Pressable>
            </View>
          ) : visible.length === 0 ? (
            <Text style={[s.sectionHint, { paddingVertical: 12 }]}>No renters match “{query}”.</Text>
          ) : (
            <View style={{ marginTop: 4 }}>
              {visible.map((c) => {
                const on = selected.includes(c.id);
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setSelected((cur) => toggleSelection(cur, c.id))}
                    style={[s.renterRow, on && s.renterRowOn]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    testID={`create-group-renter-${c.id}`}
                  >
                    {c.photo ? (
                      <Image source={{ uri: c.photo }} style={s.avatar} />
                    ) : (
                      <View style={[s.avatar, s.avatarFallback]}><Text style={s.avatarText}>{safeInitials(c.name)}</Text></View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={s.renterName} numberOfLines={1}>{c.name}</Text>
                        <Text style={s.sourceTag}>{c.source === 'match' ? 'Match' : 'Chat'}</Text>
                      </View>
                      <Text style={s.renterMeta} numberOfLines={1}>{candidateBudget(c)} · {candidateNeighborhoods(c)}</Text>
                    </View>
                    <View style={[s.selectChip, on && s.selectChipOn]}>
                      <Text style={[s.selectChipText, on && s.selectChipTextOn]}>{on ? 'Added ✓' : 'Add'}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          {candidates.length > 0 ? (
            <Pressable onPress={openPicker} style={[s.outlineBtn, { alignSelf: 'flex-start', marginTop: 10 }]} accessibilityRole="button" testID="create-group-open-picker">
              <Text style={s.outlineBtnText}>Browse more Rhome renters</Text>
            </Pressable>
          ) : null}

          {selected.length ? (
            <View style={s.selectedWrap} testID="create-group-selected-renters">
              {selected.map((id) => {
                const other = split.others.includes(id);
                return (
                  <View key={id} style={s.selectedChip}>
                    <Text style={s.selectedChipText} numberOfLines={1}>{nameOf(id)}{other ? ' · share link' : ''}</Text>
                    <Pressable onPress={() => setSelected((cur) => cur.filter((x) => x !== id))} accessibilityRole="button" accessibilityLabel={'Remove ' + nameOf(id)} hitSlop={6}>
                      <Feather name="x" size={13} color={D.muted} />
                    </Pressable>
                  </View>
                );
              })}
              {split.others.length ? (
                <Text style={s.helper} testID="create-group-share-link-note">
                  Renters marked “share link” aren't a match or chat yet, so they can't get an in-app invite. Share your invite link with them after you create the group.
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Section 2: quick basics */}
        <View style={s.card} testID="create-group-basics">
          <View style={s.sectionHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.sectionTitle}>Group basics</Text>
              <Text style={s.sectionHint}>Pre-filled from your profile</Text>
            </View>
            <Pressable onPress={() => { if (editingBasics) updateBasics({ neighborhoods: parseNeighborhoodInput(neighborhoodText) }); setEditingBasics((v) => !v); }} accessibilityRole="button" testID="create-group-edit-details">
              <Text style={s.linkText}>{editingBasics ? 'Done' : 'Edit details'}</Text>
            </Pressable>
          </View>

          {!editingBasics ? (
            <View style={s.summary} testID="create-group-summary">
              <SummaryRow label="City" value={basics.city || 'Not set'} />
              <SummaryRow label="Budget" value={budgetSummary(basics)} />
              <SummaryRow label="Neighborhoods" value={basics.neighborhoods.length ? basics.neighborhoods.join(', ') : 'Flexible'} />
              <SummaryRow label="Move-in" value={formatFriendlyMoveInDate(basics.moveIn) || 'Flexible'} last />
            </View>
          ) : (
            <View style={{ marginTop: 8 }}>
              <Field label="City" value={basics.city} onChangeText={(t: string) => updateBasics({ city: t })} placeholder="New York" />
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}><Field label="Min budget" value={basics.budgetMin} onChangeText={(t: string) => updateBasics({ budgetMin: t })} placeholder="1200" keyboardType="numeric" /></View>
                <View style={{ flex: 1 }}><Field label="Max budget" value={basics.budgetMax} onChangeText={(t: string) => updateBasics({ budgetMax: t })} placeholder="1800" keyboardType="numeric" /></View>
              </View>
              <Field label="Neighborhoods (comma separated)" value={neighborhoodText} onChangeText={(t: string) => { basicsTouched.current = true; setNeighborhoodText(t); }} placeholder="Williamsburg, Bushwick" />
              <Field label="Move-in date (YYYY-MM-DD)" value={basics.moveIn} onChangeText={(t: string) => updateBasics({ moveIn: t })} placeholder="2027-02-01" />
            </View>
          )}

          <Text style={s.fieldLabel}>Group size</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {GROUP_SIZE_CHOICES.map((o) => {
              const on = size === o.value;
              return (
                <Pressable key={o.value} onPress={() => { sizeTouched.current = true; setSize(o.value); }} style={[s.pill, on && s.pillOn]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`create-group-size-${o.value}`}>
                  <Text style={[s.pillText, on && s.pillTextOn]}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Field label="Group name (optional)" value={name} onChangeText={(t: string) => setName(t.slice(0, NAME_MAX))} placeholder={previewName} />
          {!name.trim() ? <Text style={s.helper}>We'll call it “{previewName}”.</Text> : null}

          <Pressable onPress={() => setShowExtras((v) => !v)} style={s.collapseRow} accessibilityRole="button" testID="create-group-toggle-extras">
            <Feather name={showExtras ? 'chevron-up' : 'chevron-down'} size={16} color={D.muted} />
            <Text style={s.collapseText}>Add description or vibes</Text>
            <Text style={s.optional}>Optional</Text>
          </Pressable>
          {showExtras ? (
            <View>
              <TextInput
                value={description}
                onChangeText={(t) => setDescription(t.slice(0, DESC_MAX))}
                placeholder="What is this group looking for?"
                placeholderTextColor={D.faint}
                multiline
                style={[s.input, { minHeight: 72, textAlignVertical: 'top' }, noOutline]}
              />
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {GROUP_VIBE_OPTIONS.map((v) => {
                  const on = vibes.includes(v);
                  return (
                    <Pressable key={v} onPress={() => setVibes((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]))} style={[s.pill, s.pillSm, on && s.pillOn]} accessibilityRole="button">
                      <Text style={[s.pillText, on && s.pillTextOn]}>{v}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>

        {/* Section 3: outside Rhome */}
        <View style={s.card} testID="create-group-external">
          <Pressable onPress={() => setShowExternal((v) => !v)} style={s.sectionHead} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.sectionTitle}>Invite friends outside Rhome</Text>
              <Text style={s.sectionHint}>Optional · by email or phone. You'll also get a shareable invite link right after creating.</Text>
            </View>
            <Feather name={showExternal ? 'chevron-up' : 'chevron-down'} size={18} color={D.muted} />
          </Pressable>
          {showExternal ? (
            <View style={{ marginTop: 12 }}>
              <View style={s.externalRow}>
                <TextInput
                  value={externalInput}
                  onChangeText={(t) => { setExternalInput(t); setExternalError(null); }}
                  onSubmitEditing={addExternal}
                  placeholder="Email or phone number"
                  placeholderTextColor={D.faint}
                  style={[s.input, { flex: 1 }, noOutline]}
                  autoCapitalize="none"
                />
                <Pressable onPress={addExternal} style={s.outlineBtn} accessibilityRole="button"><Text style={s.outlineBtnText}>Add</Text></Pressable>
              </View>
              {externalError ? <Text style={s.errorText}>{externalError}</Text> : null}
              {external.map((x) => (
                <View key={x.id} style={s.externalItem}>
                  <Feather name={x.type === 'email' ? 'mail' : 'phone'} size={14} color={D.muted} />
                  <Text style={{ flex: 1, fontSize: 13, color: D.ink }}>{x.value}</Text>
                  <Pressable onPress={() => setExternal((cur) => cur.filter((y) => y.id !== x.id))} accessibilityRole="button" accessibilityLabel={`Remove ${x.value}`}>
                    <Feather name="x" size={16} color={D.muted} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {error ? <Text style={[s.errorText, { marginBottom: 8 }]} testID="create-group-error">{error}</Text> : null}

        <Pressable onPress={onCreate} disabled={saving} style={[s.cta, { opacity: saving ? 0.7 : 1 }]} accessibilityRole="button" testID="create-group-submit">
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.ctaText}>{cta}</Text>}
        </Pressable>
      </ScrollView>
      <GroupRenterPickerModal
        visible={pickerOpen}
        connected={candidates}
        discoverable={discoverable.filter((d) => !candidates.some((c) => c.id === d.id))}
        loading={loadingRenters || loadingDiscover}
        selected={selected}
        onToggle={(id) => setSelected((cur) => toggleSelection(cur, id))}
        onDone={() => setPickerOpen(false)}
      />
    </WebPage>
  );
}

function SummaryRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[s.summaryRow, last && { borderBottomWidth: 0 }]}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={s.summaryValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function Field({ label, value, onChangeText, placeholder, keyboardType }: any) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={D.faint} keyboardType={keyboardType} style={[s.input, noOutline]} />
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 48, alignSelf: 'center', width: '100%', maxWidth: 640 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  backText: { color: D.muted, fontSize: 14, fontWeight: '600' },
  title: { fontSize: 24, fontWeight: '800', color: D.ink, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: D.muted, marginTop: 4, marginBottom: 16, lineHeight: 20 },

  card: {
    backgroundColor: D.card, borderRadius: 16, borderWidth: 1, borderColor: D.border, padding: 16, marginBottom: 14,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 4px 12px rgba(15,23,42,0.05)' } as any) : {}),
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: D.ink },
  sectionHint: { fontSize: 13, color: D.muted, marginTop: 2, lineHeight: 18 },
  countPill: { backgroundColor: D.coralTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  countPillText: { color: D.coralText, fontSize: 12, fontWeight: '700' },
  startingWith: { marginTop: 10, fontSize: 13, color: D.coralText, fontWeight: '700' },

  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingHorizontal: 12, height: 42,
    borderRadius: 10, borderWidth: 1, borderColor: D.inputBorder, backgroundColor: D.inputBg,
  },
  searchInput: { flex: 1, fontSize: 14, color: D.ink },

  empty: { marginTop: 12, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: D.hairline, backgroundColor: D.inputBg, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: D.ink },
  emptyText: { fontSize: 13, color: D.muted, textAlign: 'center', lineHeight: 18 },

  renterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, marginTop: 8,
    borderRadius: 12, borderWidth: 1, borderColor: D.hairline, backgroundColor: D.card,
  },
  renterRowOn: { borderColor: D.coral, backgroundColor: '#FFF7F6' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: D.canvas },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: D.border },
  avatarText: { fontSize: 14, fontWeight: '800', color: D.ink },
  renterName: { fontSize: 15, fontWeight: '700', color: D.ink, flexShrink: 1 },
  sourceTag: { fontSize: 10, fontWeight: '700', color: D.muted, backgroundColor: D.canvas, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  renterMeta: { fontSize: 12, color: D.muted, marginTop: 2 },
  selectChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: D.coral, backgroundColor: D.card },
  selectChipOn: { backgroundColor: D.coral, borderColor: D.coral },
  selectChipText: { fontSize: 13, fontWeight: '700', color: D.coralText },
  selectChipTextOn: { color: '#111111' },

  summary: { marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: D.hairline, backgroundColor: D.inputBg, paddingHorizontal: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: D.hairline },
  summaryLabel: { fontSize: 13, color: D.muted },
  summaryValue: { fontSize: 14, fontWeight: '700', color: D.ink, flex: 1, textAlign: 'right' },

  fieldLabel: { fontSize: 12, fontWeight: '700', color: D.muted, marginTop: 14, marginBottom: 6 },
  input: {
    minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: D.inputBorder,
    backgroundColor: D.inputBg, fontSize: 14, color: D.ink,
  },
  helper: { fontSize: 12, color: D.faint, marginTop: 6 },

  pill: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: D.inputBorder, backgroundColor: D.card },
  pillSm: { paddingHorizontal: 12, paddingVertical: 6 },
  pillOn: { backgroundColor: D.coral, borderColor: D.coral },
  pillText: { fontSize: 13, fontWeight: '700', color: D.ink },
  pillTextOn: { color: '#111111' },

  collapseRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, marginBottom: 10, paddingVertical: 4 },
  collapseText: { fontSize: 14, fontWeight: '700', color: D.ink, flex: 1 },
  optional: { fontSize: 11, fontWeight: '600', color: D.faint },
  linkText: { fontSize: 13, fontWeight: '700', color: D.coralText },

  externalRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  externalItem: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: D.hairline, backgroundColor: D.inputBg },
  draftBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: D.hairline, backgroundColor: D.card, marginBottom: 12 },
  draftText: { fontSize: 12, fontWeight: '700', color: D.muted },
  selectedWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, alignItems: 'center' },
  selectedChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: D.coralTint, maxWidth: '100%' },
  selectedChipText: { fontSize: 12, fontWeight: '700', color: D.ink, flexShrink: 1 },
  outlineBtn: { marginTop: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: D.ink, backgroundColor: D.card },
  outlineBtnText: { fontSize: 13, fontWeight: '700', color: D.ink },

  errorText: { color: D.danger, fontSize: 13, marginTop: 6 },
  cta: { marginTop: 6, paddingVertical: 16, borderRadius: 999, backgroundColor: D.coral, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: '#111111', fontSize: 16, fontWeight: '800' },
});
