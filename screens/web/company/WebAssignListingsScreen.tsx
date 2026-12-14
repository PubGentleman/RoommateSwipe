import React from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, CompanyShell } from './_shell';
import { notify } from '../_actions';
import { useAuth } from '../../../contexts/AuthContext';
import { getMyListings, getCompanyAgents, reassignListingAgent, mapListingToProperty } from '../../../services/listingService';
import type { Property } from '../../../types/models';
import { displayNameOf } from '../../../utils/displayName';

const SUCCESS = '#34C759';
const INFO = '#3B82F6';

type Agent = { id: string; name: string };

/**
 * Company: assign this company's real listings to one of its agents (host listings audit Wave 1 item 8).
 * It used to show 5 hardcoded demo listings and a made-up agent name, and a tap only changed local state.
 * Same logic as the phone AssignListingsScreen: getMyListings + reassignListingAgent (server checks the caller owns the listing).
 * Route: company/team/:id/assign (id = agent). Opened from the sidebar without an id, it asks which agent first.
 */
export default function WebAssignListingsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const routeAgentId: string | undefined = route?.params?.id || route?.params?.agentId || undefined;
  const [agentId, setAgentId] = React.useState<string | undefined>(routeAgentId);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [listings, setListings] = React.useState<Property[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [updating, setUpdating] = React.useState<string | null>(null);
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = React.useCallback(async () => {
    if (!user?.id) return;
    setLoading(true); setLoadError(null);
    try {
      const [raw, team] = await Promise.all([getMyListings(user.id), getCompanyAgents(user.id)]);
      const mapped = (raw || []).map((l: any) => mapListingToProperty(l)).filter(Boolean) as Property[];
      setListings(mapped.filter((l) => !l.isArchived));
      setAgents((team || []).map((a: any) => ({ id: String(a.id), name: displayNameOf(a, 'Agent') })));
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load your listings.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  React.useEffect(() => { load(); }, [load]);

  const agent = agents.find((a) => a.id === agentId);

  const toggle = async (l: Property) => {
    if (!user?.id || !agentId || updating) return;
    const assignedHere = l.assigned_agent_id === agentId;
    setUpdating(l.id);
    try {
      const ok = await reassignListingAgent(l.id, assignedHere ? '' : agentId, user.id);
      if (!ok) throw new Error('The server did not save the change.');
      setListings((prev) => prev.map((x) => (x.id === l.id ? { ...x, assigned_agent_id: assignedHere ? undefined : agentId } : x)));
      notify(assignedHere ? 'Unassigned' : 'Assigned to ' + (agent?.name || 'agent'));
    } catch (e: any) {
      notify('Could not update assignment: ' + (e?.message || 'please try again'));
    } finally {
      setUpdating(null);
    }
  };

  const assignedCount = listings.filter((l) => l.assigned_agent_id === agentId).length;

  return (
    <CompanyShell activeKey="WebCompanyTeam" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Assign Listings</Text>
        {loading ? (
          <ActivityIndicator color={C.ink2} style={{ marginTop: 24 }} />
        ) : loadError ? (
          <Text style={s.error}>{loadError}</Text>
        ) : !agentId || !agent ? (
          <View>
            <Text style={s.pageSubtitle}>{agents.length ? 'Pick an agent to assign listings to.' : 'Add an agent to your team first.'}</Text>
            {agents.map((a) => (
              <Pressable key={a.id} testID={'assign-agent-' + a.id} onPress={() => setAgentId(a.id)} style={s.row}>
                <Text style={[s.title, { flex: 1 }]}>{a.name || 'Agent'}</Text>
                <Text style={{ color: C.ink3 }}>›</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View>
            <Text style={s.pageSubtitle}>{agent.name || 'Agent'} · {assignedCount} listing{assignedCount === 1 ? '' : 's'} assigned</Text>
            <View style={s.hintBanner}>
              <Text style={[s.hintIcon, { color: INFO }]}>ⓘ</Text>
              <Text style={s.hintText}>Tap a listing to assign or unassign {agent.name || 'this agent'}. Assigned agents handle inquiries for that listing.</Text>
            </View>
            {listings.length === 0 ? <Text style={s.pageSubtitle}>You have no listings yet.</Text> : null}
            {listings.map((l) => {
              const assigned = l.assigned_agent_id === agentId;
              const other = !!l.assigned_agent_id && !assigned;
              return (
                <Pressable key={l.id} testID={'assign-listing-' + l.id} disabled={updating === l.id} onPress={() => toggle(l)}
                  style={[s.row, assigned && { borderColor: 'rgba(52,199,89,0.25)', borderWidth: 1.5 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>{l.title || l.address || 'Listing'}</Text>
                    <Text style={s.location}>{[l.neighborhood, l.city].filter(Boolean).join(', ')}</Text>
                    <Text style={s.price}>{l.price ? '$' + Number(l.price).toLocaleString('en-US') + '/mo' : ''}{l.bedrooms ? ' · ' + l.bedrooms + ' bd' : ''}</Text>
                    {other ? <Text style={s.assignedOther}>Assigned to {agents.find((a) => a.id === l.assigned_agent_id)?.name || 'another agent'} (tap to move here)</Text> : null}
                  </View>
                  <View style={s.toggleWrap}>
                    {updating === l.id ? <ActivityIndicator size="small" color={C.ink2} /> : assigned ? (
                      <View style={[s.toggleOn, { backgroundColor: 'rgba(52,199,89,0.15)' }]}>
                        <Text style={{ color: SUCCESS, fontSize: 16, fontWeight: '800' }}>✓</Text>
                      </View>
                    ) : (
                      <View style={[s.toggleOff, { borderColor: C.line }]} />
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </CompanyShell>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 580, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: C.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 4 },
  pageSubtitle: { fontSize: 13, color: C.ink2, marginBottom: 20 },
  error: { fontSize: 13, color: '#DC2626', marginTop: 12 },
  hintBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, marginBottom: 16 },
  hintIcon: { fontSize: 14, marginTop: 1 },
  hintText: { flex: 1, fontSize: 12, color: C.ink2, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, marginBottom: 10 },
  title: { fontSize: 14, fontWeight: '800', color: C.ink },
  location: { fontSize: 12, color: C.ink2, marginTop: 2 },
  price: { fontSize: 12, color: C.ink2, marginTop: 1 },
  assignedOther: { fontSize: 11, color: C.ink3, fontStyle: 'italic', marginTop: 2 },
  toggleWrap: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  toggleOn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toggleOff: { width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
});
