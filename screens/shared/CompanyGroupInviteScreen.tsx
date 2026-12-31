import React, { useEffect, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { PiInviteLayout, type PiInvitePerson } from '../../components/groups/batch5/PiInviteLayout';

/** R17 company / property manager variant, shared Pi invite layout (Batch 5). */
export const CompanyGroupInviteScreen = () => {
  const route = useRoute<any>();
  const { listingId, groupId } = route.params || {};
  const { user } = useAuth();
  const { alert: showAlert } = useConfirm();
  const navigation = useNavigation<any>();

  const [listing, setListing] = useState<any>(null);
  const [invite, setInvite] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [hostInfo, setHostInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [responding, setResponding] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      if (!isSupabaseConfigured || !listingId || !groupId) {
        setLoading(false);
        return;
      }
      try {
        const [listingRes, inviteRes, membersRes] = await Promise.all([
          supabase.from('listings').select('*').eq('id', listingId).single(),
          supabase.from('company_group_invites').select('*').eq('listing_id', listingId).eq('group_id', groupId).single(),
          supabase.from('group_members').select('user_id, users!group_members_user_id_fkey(display_name, avatar_url)').eq('group_id', groupId),
        ]);
        setListing(listingRes.data);
        setInvite(inviteRes.data);
        setMembers(membersRes.data?.map((m: any) => Array.isArray(m.users) ? m.users[0] : m.users).filter(Boolean) || []);
        if (listingRes.data?.host_id) {
          const { data: hostData } = await supabase
            .from('users')
            .select('display_name, company_name, avatar_url')
            .eq('id', listingRes.data.host_id)
            .single();
          setHostInfo(hostData);
        }
      } catch (e) {
        console.error('[CompanyGroupInvite] Error:', e);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [listingId, groupId]);

  const handleRespond = async (accept: boolean) => {
    setResponding(true);
    try {
      if (isSupabaseConfigured) {
        await supabase
          .from('company_group_invites')
          .update({ status: accept ? 'accepted' : 'declined', responded_at: new Date().toISOString() })
          .eq('listing_id', listingId)
          .eq('group_id', groupId);
      }
      if (accept) {
        navigation.replace('GroupApartmentSuggestions', { groupId, highlightListingId: listingId });
      } else {
        navigation.goBack();
      }
    } catch (e) {
      showAlert({ title: 'Error', message: 'Could not respond. Try again.' });
    } finally {
      setResponding(false);
    }
  };

  const goGroups = () => { try { navigation.navigate('GroupsList'); } catch { /* no-op */ } };

  if (loading) return <PiInviteLayout variant="company" title="" people={[]} state="open" testID="company-invite-loading" />;
  if (!invite || !listing) {
    return <PiInviteLayout variant="company" title="" people={[]} state="not_found" onBackToGroups={goGroups} testID="company-invite-not-found" />;
  }

  const status = invite.status;
  const state = status === 'accepted' ? 'accepted' : status === 'declined' ? 'declined' : 'open';
  const hostName = hostInfo?.company_name || displayNameOf(hostInfo, 'A property manager');
  const roomsAvailable = listing.rooms_available ?? (listing.bedrooms - (listing.host_lives_in ? 1 : 0));
  const pricePerPerson = listing.price ? Math.round(listing.price / Math.max(1, roomsAvailable || 1)) : null;
  const photo = Array.isArray(listing.photos) ? (typeof listing.photos[0] === 'string' ? listing.photos[0] : listing.photos[0]?.url) : listing.cover_photo || null;
  const aptMeta = [
    listing.neighborhood || listing.city || null,
    listing.bedrooms ? listing.bedrooms + 'BR' : null,
    pricePerPerson ? '$' + pricePerPerson.toLocaleString() + '/mo each' : null,
  ].filter(Boolean).join(' · ');

  const people: PiInvitePerson[] = members.map((m: any, i: number) => ({
    id: m?.id || String(i),
    name: displayNameOf(m, 'Member'),
    initials: safeInitials(displayNameOf(m, 'Member')),
  }));

  const deadline = invite.expires_at || invite.acceptance_deadline || null;
  let hoursLeft: number | null = null;
  if (deadline) {
    const t = new Date(deadline).getTime();
    if (Number.isFinite(t)) hoursLeft = Math.max(0, (t - Date.now()) / 3600000);
  }

  return (
    <PiInviteLayout
      variant="company"
      title="A Property Manager Selected Your Group"
      subtitle={hostName + ' thinks your group is a great fit for their ' + (listing.neighborhood || 'available') + ' listing.'}
      hoursLeft={hoursLeft}
      compatibility={typeof invite.match_score === 'number' ? invite.match_score : null}
      people={people}
      apartment={{ title: listing.address || listing.title || 'The apartment', meta: aptMeta || null, photo }}
      state={state as any}
      busy={responding}
      onAccept={() => handleRespond(true)}
      onDecline={() => handleRespond(false)}
      onOpenGroup={() => { try { navigation.navigate('MyGroup', { groupId }); } catch { /* no-op */ } }}
      onBackToGroups={goGroups}
      testID="company-group-invite"
    />
  );
};
