import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, CompanyShell, Card } from './_shell';
import { notify } from '../_actions';

const SUCCESS = '#34C759';
const INFO = '#3B82F6';

type Listing = {
  id: string;
  title: string;
  location: string;
  price: string;
  gradient: [string, string];
  state: 'assigned' | 'unassigned' | 'other';
};

const INITIAL: Listing[] = [
  { id: 'l1', title: 'Bright 3BR on 5th Ave',         location: 'Park Slope, Brooklyn',        price: '$4,200/mo · 3 bd 1.5 ba', gradient: ['#4ECDC4', '#5B7FFF'], state: 'assigned' },
  { id: 'l2', title: 'Modern 2BR Williamsburg',        location: 'Williamsburg, Brooklyn',     price: '$3,400/mo · 2 bd 1 ba',   gradient: ['#F59E0B', '#EF4444'], state: 'assigned' },
  { id: 'l3', title: 'Cozy Studio East Village',       location: 'East Village, Manhattan',    price: '$2,100/mo · Studio',      gradient: ['#A855F7', '#6366F1'], state: 'unassigned' },
  { id: 'l4', title: 'Spacious 4BR Prospect Heights',  location: 'Prospect Heights, Brooklyn', price: '$5,600/mo · 4 bd 2 ba',   gradient: ['#3ECF8E', '#3B82F6'], state: 'other' },
  { id: 'l5', title: 'Sunny 1BR Greenpoint',           location: 'Greenpoint, Brooklyn',       price: '$2,800/mo · 1 bd 1 ba',   gradient: ['#EC4899', '#F59E0B'], state: 'unassigned' },
];

export default function WebAssignListingsScreen() {
  const navigation = useNavigation<any>();
  const [listings, setListings] = React.useState<Listing[]>(INITIAL);
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const toggle = (id: string) => {
    setListings((prev) =>
      prev.map((l) => {
        if (l.id !== id || l.state === 'other') return l;
        return { ...l, state: l.state === 'assigned' ? 'unassigned' : 'assigned' };
      })
    );
    notify('Updated assignment');
  };

  const assignedCount = listings.filter((l) => l.state === 'assigned').length;

  return (
    <CompanyShell activeKey="WebCompanyTeam" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Assign Listings</Text>
        <Text style={s.pageSubtitle}>Jordan Kim · {assignedCount} listings assigned</Text>

        <View style={s.hintBanner}>
          <Text style={[s.hintIcon, { color: INFO }]}>ⓘ</Text>
          <Text style={s.hintText}>
            Tap a listing to assign or unassign Jordan. Assigned agents handle inquiries and
            communication for that listing.
          </Text>
        </View>

        {listings.map((l) => (
          <Pressable
            key={l.id}
            onPress={() => toggle(l.id)}
            style={[
              s.row,
              l.state === 'assigned' && { borderColor: 'rgba(52,199,89,0.25)', borderWidth: 1.5 },
              l.state === 'other' && { opacity: 0.6 },
            ]}
          >
            <View
              style={[
                s.photo,
                { backgroundImage: `linear-gradient(135deg, ${l.gradient[0]}, ${l.gradient[1]})` } as any,
              ]}
            />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{l.title}</Text>
              <Text style={s.location}>{l.location}</Text>
              <Text style={s.price}>{l.price}</Text>
              {l.state === 'other' ? (
                <Text style={s.assignedOther}>Assigned to another agent</Text>
              ) : null}
            </View>
            <View style={s.toggleWrap}>
              {l.state === 'assigned' ? (
                <View style={[s.toggleOn, { backgroundColor: 'rgba(52,199,89,0.15)' }]}>
                  <Text style={{ color: SUCCESS, fontSize: 16, fontWeight: '800' }}>✓</Text>
                </View>
              ) : l.state === 'other' ? (
                <View style={[s.toggleOther, { backgroundColor: C.bg2 }]}>
                  <Text style={{ color: C.ink3, fontSize: 13 }}>👤</Text>
                </View>
              ) : (
                <View style={[s.toggleOff, { borderColor: C.line }]} />
              )}
            </View>
          </Pressable>
        ))}
      </View>
    </CompanyShell>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 580, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: C.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 4 },
  pageSubtitle: { fontSize: 13, color: C.ink2, marginBottom: 20 },

  hintBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    padding: 12, borderRadius: 12,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    marginBottom: 16,
  },
  hintIcon: { fontSize: 14, marginTop: 1 },
  hintText: { flex: 1, fontSize: 12, color: C.ink2, lineHeight: 18 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 12, borderRadius: 14,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    marginBottom: 10,
  },
  photo: {
    width: 56, height: 56, borderRadius: 10,
    backgroundColor: '#4ECDC4',
  },
  title: { fontSize: 14, fontWeight: '800', color: C.ink },
  location: { fontSize: 12, color: C.ink2, marginTop: 2 },
  price: { fontSize: 12, color: C.ink2, marginTop: 1 },
  assignedOther: { fontSize: 11, color: C.ink3, fontStyle: 'italic', marginTop: 2 },

  toggleWrap: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  toggleOn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toggleOff: { width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
  toggleOther: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
