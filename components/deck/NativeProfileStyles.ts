import { Platform, StyleSheet } from 'react-native';

const web = Platform.OS === 'web';
const regular = web ? "'Inter', system-ui, sans-serif" : 'Inter-Regular';
const semibold = web ? "'Inter', system-ui, sans-serif" : 'Inter-SemiBold';
const heading = web ? "'Plus Jakarta Sans', Inter, system-ui, sans-serif" : 'PlusJakartaSans-Bold';

export const nativeProfileStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, gap: 20 },
  identity: { gap: 8 },
  identityRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  name: { flex: 1, fontFamily: heading, fontSize: 24, lineHeight: 30, fontWeight: '800', color: '#111111' },
  budget: { fontFamily: semibold, fontSize: 17, lineHeight: 30, color: '#111111' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  section: { gap: 10 },
  heading: { fontFamily: heading, fontSize: 18, lineHeight: 24, fontWeight: '700', color: '#111111' },
  text: { fontFamily: regular, fontSize: 15, lineHeight: 22, color: '#111111' },
  secondary: { fontFamily: regular, fontSize: 14, lineHeight: 20, color: '#5F6368' },
  insight: { backgroundColor: '#FFF1EF', borderRadius: 16, paddingVertical: 16, gap: 8, overflow: 'hidden' },
  insightHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  pi: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  piText: { fontFamily: heading, fontSize: 17, color: '#111111' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#F2F3F5', maxWidth: '100%' },
  chipShared: { backgroundColor: '#FFF1EF' },
  chipText: { fontFamily: regular, fontSize: 14, lineHeight: 20, color: '#111111', flexShrink: 1 },
  button: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonText: { fontFamily: semibold, fontSize: 14, lineHeight: 20, color: '#C62F28', flexShrink: 1 },
  photoPills: { position: 'absolute', top: 20, left: 12, right: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { minHeight: 32, paddingHorizontal: 11, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.10)', flexDirection: 'row', alignItems: 'center', gap: 5 },
  pillText: { fontFamily: semibold, fontSize: 14, color: '#111111' },
  bars: { position: 'absolute', top: 8, left: 12, right: 12, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' },
});
