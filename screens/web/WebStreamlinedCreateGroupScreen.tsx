import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator, Image } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { createGroup, friendlyGroupCreateError, sendGroupInvites, GroupData, getInviteCode, groupSupportsInviteCode } from '../../services/groupService';
import { inviteToGroup } from '../../services/groupInviteService';
import { linkListingToGroup } from '../../services/groupService';
import { GroupPropertySearchModal } from '../../components/GroupPropertySearchModal';
import { B5Switch } from '../../components/groups/batch5/Batch5UI';
import { getGroupRenterCandidates, getDiscoverableGroupRenters } from '../../services/groupRenterCandidatesService';
import { GroupRenterPickerModal } from '../../components/GroupRenterPickerModal';
import {
  loadCreateGroupDraft, saveCreateGroupDraft, clearCreateGroupDraft, isCreateGroupDraftMeaningful, type CreateGroupDraft,
} from '../../utils/createGroupDraft';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';
import { safeInitials } from '../../utils/displayName';
import { B5Page, B5TwoCol } from '../../components/groups/batch5/Batch5Page';
import {
  B5, B5Avatar, B5Badge, B5Button, B5Card, B5Chip, B5Chips, B5Divider, B5Field, B5H2, B5Input, B5Link, B5MemberRow, B5Muted,
  B5RowBetween, B5RowStart, B5Strong, useB5Desktop,
} from '../../components/groups/batch5/Batch5UI';
import { GroupCreatedHandoff } from '../../components/groups/batch5/GroupCreatedHandoff';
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
        if (nativeCreate && linkId) {
          try { await linkListingToGroup(created.id, linkId); }
          catch { notify('The listing could not be linked. You can link it from Group info.'); }
        }
        const result = await dispatchGroupInvites(created.id, split.connected, external, {
          inviteToGroup,
          sendGroupInvites: nativeCreate && isCouple
            ? (gid, invites) => sendGroupInvites(gid, invites.map((inv) => ({ ...inv, isCouple: true })))
            : sendGroupInvites,
        });
        createdDoneRef.current = true;
        await clearCreateGroupDraft(user.id);
        setDraftRestored(false);
        notify(inviteResultMessage(groupName, result, nameOf, split.others));
        let code: string | null = created.invite_code || null;
        if (!code && groupSupportsInviteCode(created)) { try { code = await getInviteCode(created.id); } catch { code = null; } }
        setCreatedGroup({ id: created.id, name: groupName, inviteCode: code });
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


  const [createdGroup, setCreatedGroup] = useState<{ id: string; name: string; inviteCode: string | null } | null>(null);
  const nativeCreate = Platform.OS !== 'web';
  const [isCouple, setIsCouple] = useState(false);
  const [linkId, setLinkId] = useState<string | null>(nativeCreate ? (route?.params?.preselectedListingId || route?.params?.listingId || null) : null);
  const [linkTitle, setLinkTitle] = useState<string | null>(null);
  const [propertyOpen, setPropertyOpen] = useState(false);
  const [addingArea, setAddingArea] = useState(false);
  const [areaDraft, setAreaDraft] = useState('');
  const desktopB5 = useB5Desktop();
  const shownNeighborhoods = editingBasics ? parseNeighborhoodInput(neighborhoodText) : basics.neighborhoods;
  const commitNeighborhoods = (list: string[]) => {
    basicsTouched.current = true;
    setBasics((b) => ({ ...b, neighborhoods: list }));
    setNeighborhoodText(list.join(', '));
    setEditingBasics(false);
  };
  const addArea = () => {
    const v = areaDraft.trim();
    if (v && !shownNeighborhoods.some((n) => n.toLowerCase() === v.toLowerCase())) commitNeighborhoods([...shownNeighborhoods, v]);
    setAreaDraft('');
    setAddingArea(false);
  };

  if (createdGroup) {
    return (
      <GroupCreatedHandoff
        groupId={createdGroup.id}
        groupName={createdGroup.name}
        inviteCode={createdGroup.inviteCode}
        onInvite={() => { try { navigation.navigate('WebGroupInvite' as any, { groupId: createdGroup.id }); } catch { /* no-op */ } }}
        onDone={() => { try { navigation.navigate('WebMyGroup' as any, { groupId: createdGroup.id }); } catch { /* no-op */ } }}
      />
    );
  }

  const basicsCard = (
    <B5Card testID="create-group-basics">
      <B5RowBetween>
        <B5H2>Group basics</B5H2>
        <B5Muted>Pre-filled from profile</B5Muted>
      </B5RowBetween>
      <B5Field label="Group name (required)">
        <B5Input value={name} onChangeText={(t: string) => setName(t.slice(0, NAME_MAX))} placeholder={previewName} maxLength={NAME_MAX} accessibilityLabel="Group name" testID="create-group-name" />
        <B5Muted>{name.length} / {NAME_MAX} characters</B5Muted>
      </B5Field>
      <B5Field label="Group size (total people)">
        <B5Chips>
          {GROUP_SIZE_CHOICES.map((o) => (
            <B5Chip key={o.value} label={o.label} active={size === o.value} onPress={() => { sizeTouched.current = true; setSize(o.value); }} testID={`create-group-size-${o.value}`} />
          ))}
        </B5Chips>
      </B5Field>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <B5Field label="Min budget / person" style={{ flex: 1 }}>
          <B5Input value={basics.budgetMin} onChangeText={(t: string) => updateBasics({ budgetMin: t })} placeholder="$ min" keyboardType="numeric" accessibilityLabel="Min budget per person" />
        </B5Field>
        <B5Field label="Max budget / person" style={{ flex: 1 }}>
          <B5Input value={basics.budgetMax} onChangeText={(t: string) => updateBasics({ budgetMax: t })} placeholder="$ max" keyboardType="numeric" accessibilityLabel="Max budget per person" />
        </B5Field>
      </View>
      <B5Field label="Target neighborhoods">
        <B5Chips>
          {shownNeighborhoods.map((n) => (
            <B5Chip key={n} label={n + ' ×'} coral onPress={() => commitNeighborhoods(shownNeighborhoods.filter((x) => x !== n))} testID={`create-group-area-${n}`} />
          ))}
          {addingArea ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', width: '100%' }}>
              <B5Input value={areaDraft} onChangeText={setAreaDraft} placeholder="Neighborhood" onSubmitEditing={addArea} autoFocus style={{ flex: 1 }} accessibilityLabel="Add neighborhood" testID="create-group-area-input" />
              <B5Button label="Add" variant="outline" onPress={addArea} />
            </View>
          ) : (
            <B5Chip label="+ Add area" onPress={() => setAddingArea(true)} testID="create-group-add-area" />
          )}
        </B5Chips>
      </B5Field>
      <B5Field label="Description or house vibes (optional)">
        <B5Input value={description} onChangeText={(t: string) => setDescription(t.slice(0, DESC_MAX))} placeholder="What is this group looking for?" multiline maxLength={DESC_MAX} accessibilityLabel="Description or house vibes" />
      </B5Field>
      {nativeCreate ? (
        <B5RowBetween>
          <Pressable onPress={() => setPropertyOpen(true)} accessibilityRole="button" accessibilityLabel="Link a property" style={{ flex: 1, minHeight: 44, justifyContent: 'center' }} testID="create-group-link-property">
            <B5Strong>{linkId ? (linkTitle || 'Property linked') : 'Link a property'}</B5Strong>
            <B5Muted>Optional</B5Muted>
          </Pressable>
          {linkId
            ? <B5Link label="Remove" onPress={() => { setLinkId(null); setLinkTitle(null); }} />
            : <B5Link label="Choose ›" onPress={() => setPropertyOpen(true)} />}
        </B5RowBetween>
      ) : null}
    </B5Card>
  );

  const selectedRows = selected.map((id, i) => {
    const c = knownWithSources.find((x) => x.id === id);
    const nm = nameOf(id);
    return (
      <B5MemberRow key={id} last={i === selected.length - 1}>
        <B5RowStart style={{ flex: 1, minWidth: 0 }}>
          <B5Avatar initials={safeInitials(nm)} tone={1} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <B5Strong numberOfLines={1}>{nm}</B5Strong>
            {c ? <B5Muted numberOfLines={1}>{candidateNeighborhoods(c)} · {candidateBudget(c)}</B5Muted> : null}
          </View>
        </B5RowStart>
        <Pressable onPress={() => setSelected((cur) => cur.filter((x) => x !== id))} accessibilityRole="button" accessibilityLabel={'Remove ' + nm} hitSlop={6}>
          <B5Badge label="Selected" tone="ok" />
        </Pressable>
      </B5MemberRow>
    );
  });

  const crewCard = (
    <B5Card testID="create-group-renters">
      <B5H2>Add your crew</B5H2>
      <B5Muted>Add renters already on Rhome or invite friends by email or phone.</B5Muted>
      {matchedUserId ? (
        <B5Muted testID="new-group-starting-with">{`Starting with ${matchedUserName || 'your match'}. They'll get an invite when you create the group.`}</B5Muted>
      ) : null}
      {selectedRows.length ? <View testID="create-group-selected-renters">{selectedRows}</View> : null}
      {split.others.length ? (
        <B5Muted testID="create-group-share-link-note">
          Renters marked "share link" aren't a match or chat yet, so they can't get an in-app invite. Share your invite link with them after you create the group.
        </B5Muted>
      ) : null}
      <B5Button label="Browse Rhome renters" variant="outline" full onPress={openPicker} testID="create-group-open-picker" />
      <B5Divider />
      <B5Field label="Invite friends outside Rhome">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <B5Input
            value={externalInput}
            onChangeText={(t: string) => { setExternalInput(t); setExternalError(null); }}
            onSubmitEditing={addExternal}
            placeholder="Email or mobile number"
            style={{ flex: 1 }}
            autoCapitalize="none"
            accessibilityLabel="Email or mobile number"
          />
          <B5Button label="Add" variant="outline" onPress={addExternal} />
        </View>
      </B5Field>
      {nativeCreate ? (
        <B5RowBetween>
          <View style={{ flex: 1, minWidth: 0 }}>
            <B5Strong>Adding as a couple?</B5Strong>
            <B5Muted>Couples share 1 bedroom and count as 1 unit</B5Muted>
          </View>
          <B5Switch value={isCouple} onValueChange={setIsCouple} accessibilityLabel="Adding as a couple?" testID="create-group-couple" />
        </B5RowBetween>
      ) : null}
      {externalError ? <B5Muted style={{ color: B5.link }}>{externalError}</B5Muted> : null}
      {external.map((x) => (
        <B5RowBetween key={x.id}>
          <B5Strong style={{ flex: 1 }}>{x.value}</B5Strong>
          <B5Link label="Remove" onPress={() => setExternal((cur) => cur.filter((y) => y.id !== x.id))} />
        </B5RowBetween>
      ))}
      {error ? <B5Muted style={{ color: B5.link }} testID="create-group-error">{error}</B5Muted> : null}
      <B5Button label={saving ? 'Creating…' : 'Create group'} onPress={onCreate} disabled={saving} full testID="create-group-submit" />
    </B5Card>
  );

  return (
    <B5Page subTitle="Create a group" desktopTitle="Create a group" testID="create-group">
      <View style={{ gap: 14 }}>
        {draftRestored ? (
          <View style={b5draft} testID="create-group-draft-restored">
            <B5Strong>Draft restored from earlier</B5Strong>
            <B5Link label="Clear draft" onPress={clearDraft} testID="create-group-clear-draft" />
          </View>
        ) : null}
        {desktopB5 ? (
          <B5TwoCol left={basicsCard} right={crewCard} style={draftRestored ? { marginTop: 16 } : undefined} />
        ) : (
          <View style={{ gap: 14 }}>{basicsCard}{crewCard}</View>
        )}
      </View>
      {nativeCreate ? (
        <GroupPropertySearchModal
          visible={propertyOpen}
          currentListingId={linkId}
          memberCount={selected.length + 1}
          onSelect={(listing) => {
            setLinkId(listing?.id || null);
            setLinkTitle(listing?.title || null);
            setPropertyOpen(false);
          }}
          onClose={() => setPropertyOpen(false)}
        />
      ) : null}
      <GroupRenterPickerModal
        visible={pickerOpen}
        connected={candidates}
        discoverable={discoverable.filter((d) => !candidates.some((c) => c.id === d.id))}
        loading={loadingRenters || loadingDiscover}
        selected={selected}
        onToggle={(id) => setSelected((cur) => toggleSelection(cur, id))}
        onDone={() => setPickerOpen(false)}
      />
    </B5Page>
  );
}

const b5draft = {
  backgroundColor: B5.coralTint, borderWidth: 1, borderColor: B5.bannerLine, borderRadius: 12,
  paddingVertical: 4, paddingHorizontal: 14, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 10,
};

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
