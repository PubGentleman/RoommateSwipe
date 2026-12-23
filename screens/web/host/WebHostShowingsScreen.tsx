/**
 * Host: group showing requests (draft 96). Confirm one of the times the group offered, or decline. Hosts see the group's
 * name and size only. Times are shown in New York time.
 */
import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { H, HostShell, Card, H1, H4, Sub, Small, Badge, Btn } from './_shell';
import { notify, confirmAction } from '../_actions';
import { listHostShowings, respondGroupShowing, cancelGroupShowing, fmtShowingTime, type HostShowing } from '../../../services/groupFeaturesService';

export default function WebHostShowingsScreen() {
  const [rows, setRows] = useState<HostShowing[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await listHostShowings(); setRows(r.rows); setAvailable(r.available); }
    catch (e: any) { notify(e?.message || 'Could not load showings'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const answer = async (r: HostShowing, time: string | null) => {
    if (!time && !(await confirmAction('Decline this showing request? The group will be told those times do not work.'))) return;
    setBusy(r.id);
    try { await respondGroupShowing(r.id, time, notes[r.id]); notify(time ? 'Showing confirmed. The group was notified.' : 'Declined'); await load(); }
    catch (e: any) { notify(e?.message || 'Could not answer'); } finally { setBusy(null); }
  };
  const cancel = async (r: HostShowing) => {
    if (!(await confirmAction('Cancel this confirmed showing? The group will be notified.'))) return;
    setBusy(r.id);
    try { await cancelGroupShowing(r.id); await load(); } catch (e: any) { notify(e?.message || 'Could not cancel'); } finally { setBusy(null); }
  };

  const pending = rows.filter((r) => r.status === 'requested');
  const other = rows.filter((r) => r.status !== 'requested');

  return (
    <HostShell activeKey="WebHostInquiries">
      <View style={{ maxWidth: 860, width: '100%' }}>
        <H1>Showing requests</H1>
        <Sub style={{ marginTop: 4 }}>Renter groups asking to see your places. Pick a time that works or decline.</Sub>
        {!available ? <Card style={{ marginTop: 20 }}><Sub>Group showings are not switched on yet.</Sub></Card> : null}
        {loading ? <ActivityIndicator style={{ marginTop: 32 }} color={H.primary} /> : (
          <>
            <H4 style={{ marginTop: 24, marginBottom: 8 }}>Waiting for you ({pending.length})</H4>
            {pending.length === 0 ? <Sub>No new requests.</Sub> : pending.map((r) => (
              <Card key={r.id} style={s.card}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <H4>{r.groupName} · {r.groupSize} {r.groupSize === 1 ? 'person' : 'people'}</H4>
                    <Small>{r.listingTitle}</Small>
                  </View>
                  <Badge variant="warning">New</Badge>
                </View>
                {r.note ? <Text style={s.note}>“{r.note}”</Text> : null}
                <Small style={{ marginTop: 10 }}>Times they offered:</Small>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                  {r.proposedTimes.map((t) => (
                    <Btn key={t} label={`Confirm ${fmtShowingTime(t)}`} size="sm" onPress={() => answer(r, t)} disabled={busy === r.id || new Date(t) < new Date()} />
                  ))}
                </View>
                <TextInput accessibilityLabel="Note to the group" value={notes[r.id] || ''} onChangeText={(v) => setNotes({ ...notes, [r.id]: v.slice(0, 300) })}
                  placeholder="Note to the group (optional), e.g. which buzzer to ring" placeholderTextColor={H.ink3} style={s.input} />
                <Btn label="Decline" variant="ghost" size="sm" onPress={() => answer(r, null)} disabled={busy === r.id} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
              </Card>
            ))}
            <H4 style={{ marginTop: 24, marginBottom: 8 }}>Past and confirmed ({other.length})</H4>
            {other.map((r) => (
              <Card key={r.id} style={[s.card, { flexDirection: 'row', alignItems: 'center' }]}>
                <View style={{ flex: 1 }}>
                  <H4>{r.groupName} · {r.listingTitle}</H4>
                  <Small>{r.status === 'confirmed' && r.confirmedTime ? `Confirmed for ${fmtShowingTime(r.confirmedTime)}` : r.status === 'declined' ? 'Declined' : 'Cancelled'}</Small>
                </View>
                {r.status === 'confirmed' && r.confirmedTime && new Date(r.confirmedTime) > new Date()
                  ? <Btn label="Cancel" variant="outline" size="sm" onPress={() => cancel(r)} disabled={busy === r.id} /> : <Badge variant="neutral">{r.status}</Badge>}
              </Card>
            ))}
          </>
        )}
      </View>
    </HostShell>
  );
}

const s = StyleSheet.create({
  card: { marginBottom: 12, padding: 18 },
  note: { marginTop: 8, color: H.ink2, fontStyle: 'italic' },
  input: { marginTop: 10, borderWidth: 1, borderColor: H.line, borderRadius: 10, padding: 10, color: H.ink },
});
