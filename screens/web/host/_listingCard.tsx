import { Wave2D3Shadow } from '../../../components/Wave2D3Card';
import React from 'react';
import WebWalkScoreRow from '../../../components/web/WebWalkScoreRow';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../../components/PrivateImage';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { H } from './_shell';
import { TOP_UPS_ENABLED } from '../../../services/topUpService';
import { isListingBoosted } from '../../../utils/hostPricing';
import { getLinesForStop } from '../../../utils/transitHelpers';
import { roomListingChipLabel } from '../../../utils/roomsForRent';
import SubwayLineBadge from '../../../components/SubwayLineBadge';
import type { Property } from '../../../types/models';

import { palette } from '../../../constants/tokens';
import { PrivateImage as FaceImage } from '../../../components/PrivateImage';
import { B6, B6_DISPLAY, B6_BODY, FACE_SAFE_POSITION, bedsLabelB6, bathsLabelB6, viewsAllTimeLabel, inquiriesLabel } from '../../../components/host/batch6Tokens';
export type Status = 'active' | 'draft' | 'paused' | 'rented' | 'archived';

const COLORS = {
  green: '#166534', orange: '#7A4B00', blue: '#4B5563', amber: palette.amberText,
  gold: '#7A4B00', archived: '#4B5563', coral: palette.coralText,
};

export function getStatus(p: Property): Status {
  if (p.isArchived) return 'archived';
  if (p.isDraft) return 'draft';
  if (p.isRented || p.rentedDate) return 'rented';
  if (p.isPaused) return 'paused';
  if (!p.available) return 'paused';
  return 'active';
}

function statusColor(s: Status): string {
  if (s === 'active') return '#E7F6EE';
  if (s === 'draft') return '#F2F3F5';
  if (s === 'paused') return '#FFF1D6';
  if (s === 'archived') return '#E4E6EB';
  return '#F2F3F5';
}

function statusLabel(s: Status): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function listedAgo(p: Property): string {
  if (!p.availableDate) return 'New';
  const days = Math.floor((Date.now() - new Date(p.availableDate).getTime()) / 86400000);
  if (days < 1) return 'Listed today';
  if (days === 1) return 'Listed 1d ago';
  return `Listed ${days}d ago`;
}

export interface ListingCardProps {
  p: Property;
  views: number;
  inquiries: number;
  verifiedHost: boolean;
  canFeature: boolean;
  menuOpen: boolean;
  onMenu: () => void;
  onClose: () => void;
  go: (k: string, params?: any) => void;
  onTogglePause: () => void;
  onMarkRented: () => void;
  onMarkAvailable: () => void;
  onPublish?: () => void;
  onDuplicate?: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
  onToggleFeatured: () => void;
  /** Visible to renters toggle. Falls back to onTogglePause. */
  onToggleVisible?: () => void;
  isCompany?: boolean;
  assignedAgent?: { id: string; full_name: string; avatar_url?: string } | null;
  onAssignAgent?: () => void;
}

export function ListingCard({
  p, views, inquiries, menuOpen, onMenu, onClose, go,
  onTogglePause, onMarkRented, onMarkAvailable, onPublish, onDuplicate, onArchive, onRestore, onDelete,
  isCompany, assignedAgent, onAssignAgent, onToggleVisible,
}: ListingCardProps) {
  const status = getStatus(p);
  const beds = bedsLabelB6(p.bedrooms);
  const baths = bathsLabelB6(p.bathrooms);
  const meta = [beds, baths, viewsAllTimeLabel(views), inquiriesLabel(inquiries)].filter(Boolean).join(' · ');
  const visible = status === 'active';
  const canToggleVisible = status === 'active' || status === 'paused';
  const photo = p.photos && p.photos.length > 0 ? p.photos[0] : null;

  const menuItem = (key: string, label: string, onPress: () => void, danger = false) => (
    <Pressable
      key={key}
      style={b.menuItem}
      onPress={() => { onClose(); onPress(); }}
      accessibilityRole="menuitem"
      testID={'listing-menu-' + key + '-' + p.id}
    >
      <Text style={[b.menuText, danger ? { color: B6.link } : null]}>{label}</Text>
    </Pressable>
  );
  const menuItems: React.ReactNode[] = [];
  if (status === 'active') {
    menuItems.push(menuItem('pause', 'Pause', onTogglePause));
    menuItems.push(menuItem('rented', 'Mark rented', onMarkRented));
  } else if (status === 'paused' || status === 'rented') {
    menuItems.push(menuItem('resume', status === 'rented' ? 'Mark available' : 'Resume', onMarkAvailable));
    if (status === 'paused') menuItems.push(menuItem('rented', 'Mark rented', onMarkRented));
  } else if (status === 'draft' && onPublish) {
    menuItems.push(menuItem('publish', 'Publish', onPublish));
  } else if (status === 'archived') {
    menuItems.push(menuItem('restore', 'Restore', onRestore));
  }
  if (onDuplicate) menuItems.push(menuItem('duplicate', 'Duplicate', onDuplicate));
  if (isCompany && onAssignAgent) menuItems.push(menuItem('agent', 'Assign agent', onAssignAgent));
  if (status !== 'archived') menuItems.push(menuItem('archive', 'Archive', onArchive));
  menuItems.push(menuItem('delete', 'Delete', onDelete, true));

  return (
    <View style={b.card} testID={'my-listing-card-' + p.id}>
      <Pressable onPress={() => go('WebHostListingDetail', { listingId: p.id })} accessibilityRole="button" accessibilityLabel={'View ' + p.title} style={b.photoWrap}>
        {photo ? (
          <FaceImage source={{ uri: photo }} style={b.photo as any} contentFit="cover" contentPosition={FACE_SAFE_POSITION as any} />
        ) : (
          <View style={[b.photo, b.photoPlaceholder]}>
            <Feather name="home" size={32} color="#9AA0A6" />
          </View>
        )}
      </Pressable>

      <View style={b.body}>
        <View style={b.rowBetween}>
          <View style={[b.badge, status === 'active' ? b.badgeOk : b.badgeNeutral]}>
            <Text style={[b.badgeText, status === 'active' ? b.badgeOkText : null]}>{p.isDraft ? 'Draft' : statusLabel(status)}</Text>
          </View>
          <Text style={b.h2}>{p.price ? '$' + Number(p.price).toLocaleString() + '/mo' : 'Price not set'}</Text>
        </View>
        <Text style={b.h2}>{p.title}</Text>
        <Text style={b.muted}>{meta}</Text>

        {canToggleVisible ? (
          <View style={b.rowBetween}>
            <Text style={b.visibleLabel}>Visible to renters</Text>
            <Pressable
              onPress={onToggleVisible || onTogglePause}
              accessibilityRole="switch"
              accessibilityState={{ checked: visible }}
              accessibilityLabel={'Visible to renters, ' + p.title}
              testID={'listing-visible-toggle-' + p.id}
              style={b.toggleTap}
            >
              <View style={[b.switch, visible ? b.switchOn : null]}>
                <View style={[b.knob, visible ? b.knobOn : null]} />
              </View>
            </Pressable>
          </View>
        ) : null}

        {isCompany && onAssignAgent ? (
          <Pressable style={b.agentRow} onPress={onAssignAgent} accessibilityRole="button">
            <Text style={b.muted} numberOfLines={1}>{assignedAgent ? (assignedAgent.full_name || 'Assigned agent') : 'Assign an agent'}</Text>
          </Pressable>
        ) : null}

        <View style={b.actions}>
          <Pressable style={[b.btn, b.btnCoral]} onPress={() => go('WebCreateListing', { listingId: p.id })} accessibilityRole="button" accessibilityLabel={'Edit ' + p.title} testID={'listing-edit-' + p.id}>
            <Text style={b.btnText}>Edit</Text>
          </Pressable>
          <Pressable style={[b.btn, b.btnOutline]} onPress={() => go('WebHostListingDetail', { listingId: p.id })} accessibilityRole="button" accessibilityLabel={'View ' + p.title} testID={'listing-view-' + p.id}>
            <Text style={b.btnText}>View</Text>
          </Pressable>
          <View style={{ position: 'relative' as any }}>
            <Pressable
              style={[b.btn, b.btnOutline, b.moreBtn]}
              onPress={onMenu}
              accessibilityRole="button"
              accessibilityLabel="More actions"
              accessibilityState={{ expanded: menuOpen }}
              testID={'listing-more-' + p.id}
            >
              <Text style={b.moreText}>⋯</Text>
            </Pressable>
            {menuOpen ? (
              <View style={b.menu} accessibilityRole="menu">
                {menuItems}
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

function Chip({ icon, children, tint }: { icon: any; children: React.ReactNode; tint?: 'coral' | 'green' | 'amber' | 'blue' }) {
  const map: Record<string, { bg: string; fg: string }> = {
    coral: { bg: '#FFE9E6', fg: COLORS.coral },
    green: { bg: '#E7F6EE', fg: COLORS.green },
    amber: { bg: '#FFF1D6', fg: COLORS.amber },
    blue: { bg: '#F2F3F5', fg: '#111111' },
  };
  const c = tint ? map[tint] : { bg: H.bg2, fg: H.ink3 };
  return (
    <View style={[s.chip, { backgroundColor: c.bg }]}>
      <Feather name={icon} size={11} color={c.fg} />
      <Text style={[s.chipText, { color: c.fg }]}>{children}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: H.bg, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', overflow: 'hidden' },
  cardPhoto: { height: 200, position: 'relative' as any },
  photoImg: { width: '100%', height: '100%' },
  photoGradient: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, height: 100 },
  statusBadge: { position: 'absolute' as any, top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#111111' },
  statusBadgeText: { fontSize: 14, fontWeight: '800', color: '#111111', letterSpacing: 0.4, textTransform: 'uppercase' as any },
  priceOnPhoto: { position: 'absolute' as any, left: 14, bottom: 12 },
  priceText: { fontSize: 22, fontWeight: '900', color: '#fff' },
  pricePeriod: { fontSize: 14, fontWeight: '600', color: 'rgba(255,255,255,0.85)' },
  boostedPill: { position: 'absolute' as any, top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: '#FFF1D6', borderWidth: 1, borderColor: '#FFB000' },
  boostedPillText: { fontSize: 14, fontWeight: '800', color: COLORS.amber, letterSpacing: 0.3 },

  cardBody: { padding: 14, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '800', color: H.ink },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(34,197,94,0.12)' },
  verifiedBadgeText: { fontSize: 14, fontWeight: '800', color: COLORS.green, letterSpacing: 0.3 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  locText: { flex: 1, fontSize: 14, color: H.ink3 },

  transitRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  transitBadges: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  transitMore: { fontSize: 14, fontWeight: '700', color: H.ink3, marginLeft: 4 },

  walkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  walkScore: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  walkScoreText: { fontSize: 14, fontWeight: '800' },
  walkLabel: { fontSize: 14, color: H.ink3, fontWeight: '600' },

  inquiryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(255,90,74,0.08)', borderWidth: 1, borderColor: 'rgba(255,90,74,0.18)' },
  inquiryRowEmpty: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  inquiryRowText: { fontSize: 14, color: H.ink2 },
  inquiryRowTextEmpty: { fontSize: 14, color: H.ink3 },

  statsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 44, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,90,74,0.3)', backgroundColor: 'rgba(255,90,74,0.05)' },
  statsBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.coral },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  chipText: { fontSize: 14, fontWeight: '700' },

  reviewsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  reviewsText: { fontSize: 14, color: H.ink3, fontWeight: '600' },

  divider: { height: 1, backgroundColor: H.lineLight, marginVertical: 4 },

  agentRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  agentAv: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  agentAvEmpty: { backgroundColor: H.bg, borderWidth: 1, borderColor: H.line },
  agentAvImg: { width: 28, height: 28, borderRadius: 14 },
  agentAvText: { fontSize: 14, fontWeight: '800', color: '#C62F28' },
  agentText: { fontSize: 14, fontWeight: '600', color: H.ink2, flexShrink: 1 },

  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  actGhost: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, minHeight: 44, paddingVertical: 7, borderRadius: 8, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  actGhostText: { fontSize: 14, fontWeight: '700', color: H.ink2 },
  actIcon: { width: 44, height: 44, borderRadius: 8, borderWidth: 1, borderColor: H.line, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg2 },

  menu: { position: 'absolute' as any, top: 48, right: 0, minWidth: 170, backgroundColor: H.bg, borderRadius: 10, borderWidth: 1, borderColor: H.line, paddingVertical: 4, zIndex: 100, boxShadow: '0 4px 16px rgba(0,0,0,0.08)' as any },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  menuText: { fontSize: 14, color: H.ink, fontWeight: '600' },
});

const b = StyleSheet.create({
  card: { backgroundColor: B6.card, borderWidth: 1, borderColor: B6.line, borderRadius: 16, overflow: 'visible', width: '100%' },
  photoWrap: { width: '100%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 4 / 5, maxHeight: 220 },
  photoPlaceholder: { backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  h2: { ...B6_DISPLAY, fontSize: 18, fontWeight: '700', lineHeight: 23, color: B6.ink },
  muted: { ...B6_BODY, fontSize: 14, color: B6.muted },
  visibleLabel: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  badge: { minHeight: 28, paddingHorizontal: 10, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  badgeOk: { backgroundColor: B6.okBg },
  badgeOkText: { color: B6.okInk },
  badgeNeutral: { backgroundColor: B6.canvas, borderWidth: 1, borderColor: B6.line },
  toggleTap: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  switch: { width: 48, height: 28, borderRadius: 999, backgroundColor: B6.toggleOff, justifyContent: 'center' },
  switchOn: { backgroundColor: B6.ink },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', marginLeft: 3 },
  knobOn: { marginLeft: 23 },
  agentRow: { minHeight: 44, justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  btn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnCoral: { backgroundColor: B6.coral },
  btnOutline: { backgroundColor: B6.card, borderWidth: 1.5, borderColor: B6.lineStrong },
  btnText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
  moreBtn: { flex: 0, width: 44, minWidth: 44, paddingHorizontal: 0 },
  moreText: { fontSize: 20, fontWeight: '700', color: B6.ink, lineHeight: 22 },
  menu: {
    position: 'absolute' as any, bottom: 50, right: 0, minWidth: 180, backgroundColor: B6.card, borderRadius: 12,
    borderWidth: 1, borderColor: B6.line, paddingVertical: 4, zIndex: 100,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 24px rgba(17,17,17,0.12)' } as any) : { elevation: 4 }),
  },
  menuItem: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  menuText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
});
