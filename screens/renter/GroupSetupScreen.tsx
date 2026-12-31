import React, { useEffect, useMemo, useRef, useState } from 'react';
import WebGroupSetupScreen from '../web/WebGroupSetupScreen';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Share,
  Platform,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { Feather } from '../../components/VectorIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { createPreformedGroup } from '../../services/preformedGroupService';
import { RhomeLogo } from '../../components/RhomeLogo';
import { Spacing } from '../../constants/theme';
import { GroupRenterPickerModal } from '../../components/GroupRenterPickerModal';
import { getGroupRenterCandidates, getDiscoverableGroupRenters } from '../../services/groupRenterCandidatesService';
import {
  loadCreateGroupDraft, saveCreateGroupDraft, clearCreateGroupDraft, isCreateGroupDraftMeaningful,
} from '../../utils/createGroupDraft';
import { splitSelectedByConnection, toggleSelection, type RenterCandidate } from '../../utils/streamlinedCreateGroup';

const SIZE_OPTIONS = [2, 3, 4, 5];

type InviteMethod = 'email' | 'phone';

interface InviteEntry {
  method: InviteMethod;
  value: string;
  sent: boolean;
}

interface Props {
  onComplete: (groupId: string, inviteCode: string) => void;
  onSkip?: () => void;
}

function LegacyGroupSetupScreen({onComplete, onSkip }: Props) {
  if (Platform.OS === 'web') return <WebGroupSetupScreen />;
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { alert: showAlert } = useConfirm();

  const [groupName, setGroupName] = useState('');
  const [groupSize, setGroupSize] = useState(2);
  const [invites, setInvites] = useState<InviteEntry[]>([
    { method: 'email', value: '', sent: false },
  ]);
  const [saving, setSaving] = useState(false);
  const [groupCreated, setGroupCreated] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [groupId, setGroupId] = useState('');
  const [copied, setCopied] = useState(false);
  const [sendingIdx, setSendingIdx] = useState<number | null>(null);


  // In-place "Add renters from Rhome (optional)" picker (Dec 28 2026). Never navigates away from this screen.
  const [connectedRenters, setConnectedRenters] = useState<RenterCandidate[]>([]);
  const [discoverRenters, setDiscoverRenters] = useState<RenterCandidate[]>([]);
  const [loadingPicker, setLoadingPicker] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedRenters, setSelectedRenters] = useState<string[]>([]);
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
    return out;
  }, [connectedRenters, discoverRenters, restoredRenters]);
  const renterSplit = useMemo(() => splitSelectedByConnection(selectedRenters, knownRenters), [selectedRenters, knownRenters]);
  const renterName = (id: string) => knownRenters.find((c) => c.id === id)?.name || 'Rhome renter';

  useEffect(() => {
    let alive = true;
    const uid = user?.id;
    if (!uid || draftLoadedFor.current === uid) return;
    draftLoadedFor.current = uid;
    loadCreateGroupDraft(uid).then((d) => {
      if (!alive) return;
      if (d && isCreateGroupDraftMeaningful(d)) {
        setGroupName(d.name);
        if (d.sizeTouched) setGroupSize(d.size);
        setSelectedRenters(d.selected);
        setRestoredRenters(d.selectedRenters.map((r) => ({ id: r.id, name: r.name || 'Rhome renter', photo: null, neighborhoods: [], source: r.source })));
        setDraftRestored(true);
      }
      draftReady.current = true;
    });
    return () => { alive = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!draftReady.current || !user?.id || createdRef.current) return;
    const size = (groupSize === 2 || groupSize === 3 ? groupSize : 4) as 2 | 3 | 4;
    const d = {
      name: groupName, description: '', vibes: [], city: '', budgetMin: '', budgetMax: '', neighborhoods: [], neighborhoodText: '', moveIn: '',
      basicsTouched: false, size, sizeTouched: groupSize !== 2, selected: selectedRenters,
      selectedRenters: selectedRenters.map((id) => { const c = knownRenters.find((k) => k.id === id); return { id, name: c?.name || '', source: c?.source || 'match' }; }),
      external: [], showExtras: false,
    };
    const t = setTimeout(() => {
      if (createdRef.current) return;
      if (isCreateGroupDraftMeaningful(d)) saveCreateGroupDraft(user.id, d);
      else clearCreateGroupDraft(user.id);
    }, 300);
    return () => clearTimeout(t);
  }, [user?.id, groupName, groupSize, selectedRenters, knownRenters]);

  const clearDraft = () => {
    clearCreateGroupDraft(user?.id);
    setDraftRestored(false);
    setGroupName('');
    setGroupSize(2);
    setSelectedRenters([]);
  };

  const handleSizeChange = (size: number) => {
    setGroupSize(size);
    const othersCount = size - 1;
    const newInvites = [...invites];
    while (newInvites.length < othersCount) {
      newInvites.push({ method: 'email', value: '', sent: false });
    }
    setInvites(newInvites.slice(0, othersCount));
  };

  const updateInvite = (index: number, field: keyof InviteEntry, val: string | InviteMethod) => {
    const updated = [...invites];
    if (field === 'method') {
      updated[index] = { ...updated[index], method: val as InviteMethod, value: '', sent: false };
    } else {
      updated[index] = { ...updated[index], [field]: val };
    }
    setInvites(updated);
  };

  const getInviteUrl = (code: string) => {
    return Linking.createURL(`join/${code}`);
  };

  const sendInvite = async (index: number) => {
    const entry = invites[index];
    if (!entry.value.trim()) return;

    const code = inviteCode;
    const url = getInviteUrl(code);
    const message = `You're invited to join ${groupName || 'our group'} on Rhome! 🏠\n\nTap the link to join and start apartment hunting together:\n${url}\n\nOr use invite code: ${code}`;

    setSendingIdx(index);

    try {
      if (entry.method === 'email') {
        const subject = `Join ${groupName || 'our group'} on Rhome`;
        const mailUrl = `mailto:${entry.value.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
        const canOpen = await Linking.canOpenURL(mailUrl);
        if (canOpen) {
          await Linking.openURL(mailUrl);
        } else {
          await showAlert({ title: 'Unable to open email', message: 'No email app found. You can share the invite link instead.' });
          setSendingIdx(null);
          return;
        }
      } else {
        const smsBody = Platform.OS === 'ios'
          ? `sms:${entry.value.trim()}&body=${encodeURIComponent(message)}`
          : `sms:${entry.value.trim()}?body=${encodeURIComponent(message)}`;
        const canOpen = await Linking.canOpenURL(smsBody);
        if (canOpen) {
          await Linking.openURL(smsBody);
        } else {
          await showAlert({ title: 'Unable to open messages', message: 'No SMS app found. You can share the invite link instead.' });
          setSendingIdx(null);
          return;
        }
      }

      const updated = [...invites];
      updated[index] = { ...updated[index], sent: true };
      setInvites(updated);
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to send invite. Try sharing the link instead.' });
    } finally {
      setSendingIdx(null);
    }
  };

  const handleCreateGroup = async () => {
    setSaving(true);
    try {
      const memberNames = [
        ...invites.map((inv, idx) => inv.value.trim() || `Roommate ${idx + 1}`),
        ...selectedRenters.map((id) => renterName(id)),
      ];
      const group = await createPreformedGroup(user!.id, {
        name: groupName.trim() || undefined,
        groupSize,
        memberNames,
      });
      if (group) {
        createdRef.current = true;
        await clearCreateGroupDraft(user?.id);
        setGroupId(group.id);
        setInviteCode(group.invite_code);
        setGroupCreated(true);
      } else {
        setSaving(false);
      }
    } catch (e) {
      console.error('[GroupSetup] Create failed:', e);
      setSaving(false);
    }
  };

  const handleShareLink = async () => {
    const url = getInviteUrl(inviteCode);
    const displayName = groupName || 'our group';
    await Share.share({
      message: `Join ${displayName} on Rhome!\n\nTap to join: ${url}\n\nOr use invite code: ${inviteCode}`,
    });
  };

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDone = () => {
    onComplete(groupId, inviteCode);
  };

  if (groupCreated) {
    const sentCount = invites.filter(i => i.sent).length;
    const totalInvites = invites.length;

    return (
      <ScrollView
        style={[styles.container, { paddingTop: insets.top + 20 }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.successIcon}>
          <Feather name="check-circle" size={48} color="#22C55E" />
        </View>
        <Text style={styles.headline}>Group Created!</Text>
        {groupName ? <Text style={styles.groupNameBadge}>{groupName}</Text> : null}
        <Text style={styles.subheadline}>
          Now invite your roommates. They'll join your group, see your saved apartments, and get all notifications.
        </Text>

        <View style={styles.inviteSection}>
          <Text style={styles.label}>Send invitations</Text>
          {invites.map((entry, idx) => (
            <View key={idx} style={styles.inviteRow}>
              <View style={styles.methodToggle}>
                <Pressable
                  style={[styles.methodBtn, entry.method === 'email' && styles.methodBtnActive]}
                  onPress={() => !entry.sent && updateInvite(idx, 'method', 'email')}
                >
                  <Feather name="mail" size={14} color={entry.method === 'email' ? '#22C55E' : '#666'} />
                </Pressable>
                <Pressable
                  style={[styles.methodBtn, entry.method === 'phone' && styles.methodBtnActive]}
                  onPress={() => !entry.sent && updateInvite(idx, 'method', 'phone')}
                >
                  <Feather name="smartphone" size={14} color={entry.method === 'phone' ? '#22C55E' : '#666'} />
                </Pressable>
              </View>
              <TextInput
                style={[styles.inviteInput, entry.sent && styles.inviteInputSent]}
                placeholder={entry.method === 'email' ? `Roommate ${idx + 1} email` : `Roommate ${idx + 1} phone`}
                placeholderTextColor={theme.textSecondary}
                value={entry.value}
                onChangeText={(text) => updateInvite(idx, 'value', text)}
                keyboardType={entry.method === 'email' ? 'email-address' : 'phone-pad'}
                autoCapitalize="none"
                editable={!entry.sent}
              />
              {entry.sent ? (
                <View style={styles.sentBadge}>
                  <Feather name="check" size={14} color="#22C55E" />
                </View>
              ) : (
                <Pressable
                  style={[styles.sendBtn, !entry.value.trim() && styles.sendBtnDisabled]}
                  onPress={() => sendInvite(idx)}
                  disabled={!entry.value.trim() || sendingIdx === idx}
                >
                  {sendingIdx === idx ? (
                    <ActivityIndicator size="small" color="#22C55E" />
                  ) : (
                    <Feather name="send" size={14} color={entry.value.trim() ? '#22C55E' : '#444'} />
                  )}
                </Pressable>
              )}
            </View>
          ))}
        </View>

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>or share link</Text>
          <View style={styles.dividerLine} />
        </View>

        <Pressable style={styles.shareBtn} onPress={handleShareLink}>
          <Feather name="share-2" size={18} color="#fff" />
          <Text style={styles.shareBtnText}>Share Invite Link</Text>
        </Pressable>

        <Pressable style={styles.codeBtn} onPress={handleCopyCode}>
          <Feather name={copied ? 'check' : 'clipboard'} size={16} color="#22C55E" />
          <Text style={styles.codeBtnText}>
            {copied ? 'Copied!' : `Copy Code: ${inviteCode}`}
          </Text>
        </Pressable>

        <View style={styles.featuresList}>
          <Text style={styles.featuresTitle}>Once they join, everyone can:</Text>
          <View style={styles.featureRow}>
            <Feather name="heart" size={14} color="#22C55E" />
            <Text style={styles.featureText}>Save apartments to a shared list</Text>
          </View>
          <View style={styles.featureRow}>
            <Feather name="message-circle" size={14} color="#22C55E" />
            <Text style={styles.featureText}>See chats with hosts and agents</Text>
          </View>
          <View style={styles.featureRow}>
            <Feather name="bell" size={14} color="#22C55E" />
            <Text style={styles.featureText}>Get notified about tours and bookings</Text>
          </View>
          <View style={styles.featureRow}>
            <Feather name="thumbs-up" size={14} color="#22C55E" />
            <Text style={styles.featureText}>Vote on listings together</Text>
          </View>
        </View>

        <Pressable style={styles.doneBtn} onPress={handleDone}>
          <Text style={styles.doneBtnText}>
            {sentCount > 0 ? 'Continue' : 'Start Searching'}
          </Text>
          <Feather name="arrow-right" size={18} color="#fff" />
        </Pressable>

        {sentCount < totalInvites && sentCount === 0 ? (
          <Text style={styles.reminderText}>
            You can always invite roommates later from your group settings
          </Text>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 20 }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.logoWrap}>
        <RhomeLogo size="sm" />
      </View>

      <Text style={styles.headline}>Set up your group</Text>
      <Text style={styles.subheadline}>
        You'll be the Group Lead {'\u2014'} you can start searching right away
      </Text>

      {draftRestored ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }} testID="create-group-draft-restored">
          <Feather name="rotate-ccw" size={13} color={theme.textSecondary} />
          <Text style={{ fontSize: 12, color: theme.textSecondary, fontWeight: '700' }}>Draft restored</Text>
          <Pressable onPress={clearDraft} hitSlop={8} testID="create-group-clear-draft"><Text style={{ fontSize: 12, color: '#FF5A4A', fontWeight: '700' }}>Clear draft</Text></Pressable>
        </View>
      ) : null}

      <View style={styles.field} testID="create-group-renters">
        <Text style={styles.label}>Add renters from Rhome (optional)</Text>
        <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 8 }}>
          Optional — create your group now and share your invite link right after.
        </Text>
        {selectedRenters.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }} testID="create-group-selected-renters">
            {selectedRenters.map((id) => (
              <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,107,91,0.14)' }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text }}>{renterName(id)}</Text>
                <Pressable onPress={() => setSelectedRenters((cur) => cur.filter((x) => x !== id))} hitSlop={6} accessibilityLabel={'Remove ' + renterName(id)}>
                  <Feather name="x" size={13} color={theme.textSecondary} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" testID="create-group-browse-roommates"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border }}>
          <Feather name="user-plus" size={16} color={theme.textSecondary} />
          <Text style={{ flex: 1, fontSize: 14, color: theme.text }}>{selectedRenters.length ? `${selectedRenters.length} selected · browse more renters` : 'Browse Rhome renters'}</Text>
          <Feather name="chevron-right" size={16} color={theme.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Group name (optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., The Brooklyn Crew"
          placeholderTextColor={theme.textSecondary}
          value={groupName}
          onChangeText={setGroupName}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>How many people total?</Text>
        <View style={styles.sizeRow}>
          {SIZE_OPTIONS.map(size => (
            <Pressable
              key={size}
              style={[
                styles.sizeBtn,
                groupSize === size && styles.sizeBtnActive,
              ]}
              onPress={() => handleSizeChange(size)}
            >
              <Text
                style={[
                  styles.sizeBtnText,
                  groupSize === size && styles.sizeBtnTextActive,
                ]}
              >
                {size}{size === 5 ? '+' : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Pressable
        style={[styles.continueBtn, saving && styles.continueBtnDisabled]}
        onPress={handleCreateGroup}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <>
            <Text style={styles.continueBtnText}>Create Group</Text>
            <Feather name="arrow-right" size={18} color="#fff" />
          </>
        )}
      </Pressable>

      {onSkip ? (
        <Pressable style={styles.skipBtn} onPress={onSkip}>
          <Text style={styles.skipText}>Skip for now</Text>
        </Pressable>
      ) : null}
      <GroupRenterPickerModal
        visible={pickerOpen}
        connected={connectedRenters}
        discoverable={discoverRenters.filter((d) => !connectedRenters.some((c) => c.id === d.id))}
        loading={loadingPicker}
        selected={selectedRenters}
        onToggle={(id) => setSelectedRenters((cur) => toggleSelection(cur, id))}
        onDone={() => setPickerOpen(false)}
      />
    </ScrollView>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 60,
  },
  logoWrap: {
    alignItems: 'center',
    marginBottom: 24,
  },
  successIcon: {
    alignItems: 'center',
    marginBottom: 16,
  },
  headline: {
    fontSize: 26,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  groupNameBadge: {
    fontSize: 15,
    fontWeight: '600',
    color: '#22C55E',
    textAlign: 'center',
    marginBottom: 6,
  },
  subheadline: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 28,
  },
  field: {
    marginBottom: 24,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
    marginBottom: 10,
  },
  input: {
    backgroundColor: theme.surface2,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: theme.text,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  sizeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  sizeBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: theme.surface3,
  },
  sizeBtnActive: {
    backgroundColor: 'rgba(34,197,94,0.15)',
    borderColor: '#22C55E',
  },
  sizeBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  sizeBtnTextActive: {
    color: '#22C55E',
  },
  inviteSection: {
    marginBottom: 20,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  methodToggle: {
    flexDirection: 'row',
    backgroundColor: theme.surface2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  methodBtn: {
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  methodBtnActive: {
    backgroundColor: 'rgba(34,197,94,0.15)',
  },
  inviteInput: {
    flex: 1,
    backgroundColor: theme.surface2,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: theme.text,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  inviteInputSent: {
    opacity: 0.5,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(34,197,94,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: theme.surface1,
  },
  sentBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(34,197,94,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.surface3,
  },
  dividerText: {
    fontSize: 12,
    color: theme.textSecondary,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#22C55E',
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 10,
  },
  shareBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  codeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(34,197,94,0.1)',
    borderRadius: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.3)',
    marginBottom: 20,
  },
  codeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#22C55E',
  },
  featuresList: {
    backgroundColor: theme.surface1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
  },
  featuresTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 12,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  featureText: {
    fontSize: 13,
    color: theme.textMuted,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#22C55E',
    borderRadius: 14,
    paddingVertical: 16,
    marginTop: 12,
  },
  continueBtnDisabled: {
    opacity: 0.6,
  },
  continueBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#22C55E',
    borderRadius: 14,
    paddingVertical: 16,
  },
  doneBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  skipBtn: {
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 10,
  },
  skipText: {
    fontSize: 14,
    color: theme.textSecondary,
  },
  reminderText: {
    fontSize: 12,
    color: theme.textSecondary,
    textAlign: 'center',
    marginTop: 12,
  },
});

/** Batch 5: the shared renter-group screen on every platform. */
export default function GroupSetupScreen(_props?: Props) {
  return <WebGroupSetupScreen />;
}
