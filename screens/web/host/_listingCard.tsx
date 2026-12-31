import { BoostedBadge } from '../../../components/boost/BoostKit';
import { Wave2D3Shadow } from '../../../components/Wave2D3Card';
import React from 'react';
import WebWalkScoreRow from '../../../components/web/WebWalkScoreRow';
import { View, Text, Pressable, StyleSheet } from 'react-native';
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
import { pluralLabel } from '../../../utils/pluralize';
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
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
  onToggleFeatured: () => void;
  isCompany?: boolean;
  assignedAgent?: { id: string; full_name: string; avatar_url?: string } | null;
  onAssignAgent?: () => void;
}

export function ListingCard({
  p, views, inquiries, verifiedHost, canFeature, menuOpen, onMenu, onClose, go,
  onTogglePause, onMarkRented, onMarkAvailable, onPublish, onArchive, onRestore, onDelete, onToggleFeatured,
  isCompany, assignedAgent, onAssignAgent,
}: ListingCardProps) {
  const status = getStatus(p);
  const sColor = statusColor(status);
  const boosted = isListingBoosted(p);
  const featured = (p as any).featured && !boosted;
  const rate = views > 0 && inquiries > 0 ? ((inquiries / views) * 100).toFixed(1) : '0.0';

  const transitLines: string[] = [];
  ((p as any).transitInfo?.stops || []).forEach((stop: any) => {
    getLinesForStop(stop).forEach((line: string) => {
      if (!transitLines.includes(line)) transitLines.push(line);
    });
  });

  const ws = (p as any).walkScore as number | undefined;

  return (
    <Wave2D3Shadow style={{ width: 380, maxWidth: '100%' }}><View style={s.card}>
      <Pressable onPress={() => go('WebHostListingDetail', { listingId: p.id })} style={s.cardPhoto}>
        {p.photos && p.photos.length > 0 ? (
          <Image source={{ uri: p.photos[0] }} style={s.photoImg} resizeMode="cover" />
        ) : (
          <View style={[s.photoImg, { backgroundColor: H.bg2, alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="home" size={36} color={H.ink4} />
          </View>
        )}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} style={s.photoGradient} />
        <View style={[s.statusBadge, { backgroundColor: sColor }]}>
          <View style={s.statusDot} />
          <Text style={s.statusBadgeText}>{p.isDraft ? 'Draft' : statusLabel(status)}</Text>
        </View>
        <View style={s.priceOnPhoto}>
          <Text style={s.priceText}>${p.price?.toLocaleString()}<Text style={s.pricePeriod}>/mo</Text></Text>
        </View>
        {boosted ? (
          <View style={{ position: 'absolute', top: 12, right: 12 }} pointerEvents="none">
            <BoostedBadge msLeft={p.listingBoost?.expiresAt ? new Date(p.listingBoost.expiresAt).getTime() - Date.now() : null} />
          </View>
        ) : featured ? (
          <View style={[s.boostedPill, { backgroundColor: '#F2F3F5', borderColor: 'rgba(17,17,17,0.08)' }]}>
            <Text style={[s.boostedPillText, { color: '#111111' }]}>Featured</Text>
          </View>
        ) : null}
      </Pressable>

      <View style={s.cardBody}>
        <Pressable onPress={() => go('WebHostListingDetail', { listingId: p.id })}>
          <View style={s.titleRow}>
            <Text style={s.title} numberOfLines={1}>{p.title}</Text>
            {verifiedHost ? (
              <View style={s.verifiedBadge}>
                <Feather name="shield" size={10} color={COLORS.green} />
                <Text style={s.verifiedBadgeText}>ID verified</Text>
              </View>
            ) : null}
          </View>
          <View style={s.locRow}>
            <Feather name="map-pin" size={11} color={COLORS.coral} />
            <Text style={s.locText} numberOfLines={1}>
              {p.neighborhood ? `${p.neighborhood}, ` : ''}{p.city}
              {p.bedrooms || p.bathrooms ? ` · ${p.bedrooms} bd ${p.bathrooms} ba` : ''}
            </Text>
          </View>
        </Pressable>

        {transitLines.length > 0 ? (
          <View style={s.transitRow}>
            <Feather name="navigation" size={10} color={H.ink4} />
            <View style={s.transitBadges}>
              {transitLines.slice(0, 8).map((line) => (
                <SubwayLineBadge key={line} line={line} size="sm" />
              ))}
              {transitLines.length > 8 ? <Text style={s.transitMore}>+{transitLines.length - 8}</Text> : null}
            </View>
          </View>
        ) : null}

        {(ws != null || (p as any).transitScore != null) ? (
          <WebWalkScoreRow
            walkScore={ws ?? null}
            transitScore={(p as any).transitScore ?? null}
            meta={(p as any).walkScoreMeta}
          />
        ) : null}

        <Pressable
          style={inquiries > 0 ? s.inquiryRow : s.inquiryRowEmpty}
          onPress={() => inquiries > 0 ? go('WebHostInquiries', { listingId: p.id }) : (TOP_UPS_ENABLED ? go('WebListingBoost', { listingId: p.id }) : go('WebListingPerformance', { id: p.id, listingId: p.id }))}
        >
          <Feather name={inquiries > 0 ? 'users' : 'message-square'} size={14} color={inquiries > 0 ? COLORS.coral : H.ink3} />
          <Text style={inquiries > 0 ? s.inquiryRowText : s.inquiryRowTextEmpty}>
            {inquiries > 0
              ? <><Text style={{ color: COLORS.coral, fontWeight: '700' }}>{inquiries} renter{inquiries !== 1 ? 's' : ''}</Text> interested</>
              : (TOP_UPS_ENABLED
                  ? <>No inquiries yet — <Text style={{ color: COLORS.coral, fontWeight: '700' }}>Boost to get noticed</Text></>
                  : <>No inquiries yet</>)}
          </Text>
          <Feather name="chevron-right" size={14} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
        </Pressable>

        <Pressable style={s.statsBtn} onPress={() => go('WebListingPerformance', { id: p.id, listingId: p.id })}>
          <Feather name="bar-chart-2" size={12} color={COLORS.coral} />
          <Text style={s.statsBtnText}>View Stats</Text>
          <Feather name="chevron-right" size={12} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
        </Pressable>

        <View style={s.chips}>
          <Chip icon="eye">{views} {pluralLabel(views, 'view', 'views')}, all time</Chip>
          <Chip icon="heart" tint={inquiries > 0 ? 'coral' : undefined}>{inquiries} {pluralLabel(inquiries, 'inquiry', 'inquiries')}</Chip>
          {inquiries > 0 ? (
            <Chip icon="trending-up" tint="green">{rate}% rate</Chip>
          ) : (
            <Chip icon="clock">{listedAgo(p)}</Chip>
          )}
          {(() => {
            const totalRooms = Array.isArray((p as any).rooms) ? (p as any).rooms.length : 0;
            const openRooms = typeof (p as any).openRoomsCount === 'number' ? (p as any).openRoomsCount : totalRooms;
            const { label, hasRooms } = roomListingChipLabel({
              roomType: p.roomType,
              openRoomsCount: (p as any).openRoomsCount,
              rooms: (p as any).rooms,
            });
            const icon = !hasRooms ? 'home' : p.roomType === 'shared_room' ? 'users' : 'key';
            const chipLabel = openRooms >= 2
              ? `${openRooms} rooms`
              : openRooms === 1 && totalRooms >= 2
                ? `1 of ${totalRooms} rooms`
                : openRooms === 1 && hasRooms
                  ? '1 room'
                  : label;
            return <Chip icon={icon} tint={!hasRooms ? 'amber' : 'blue'}>{chipLabel}</Chip>;
          })()}
        </View>

        <Pressable style={s.reviewsRow} onPress={() => go('WebHostListingDetail', { listingId: p.id })}>
          <Feather name="star" size={12} color={p.average_rating ? COLORS.gold : H.ink4} />
          <Text style={s.reviewsText}>
            {p.average_rating
              ? `${p.average_rating.toFixed(1)} rating · ${p.review_count || 0} review${(p.review_count || 0) !== 1 ? 's' : ''}`
              : 'No reviews yet'}
          </Text>
          <Feather name="chevron-right" size={12} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
        </Pressable>

        {isCompany && onAssignAgent ? (
          <Pressable style={s.agentRow} onPress={onAssignAgent}>
            {assignedAgent ? (
              <>
                <View style={s.agentAv}>
                  {assignedAgent.avatar_url ? (
                    <Image source={{ uri: assignedAgent.avatar_url }} style={s.agentAvImg} />
                  ) : (
                    <Text style={s.agentAvText}>{(assignedAgent.full_name || 'A').charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <Text style={s.agentText} numberOfLines={1}>{assignedAgent.full_name || 'Assigned Agent'}</Text>
              </>
            ) : (
              <>
                <View style={[s.agentAv, s.agentAvEmpty]}>
                  <Feather name="user-plus" size={11} color={H.ink4} />
                </View>
                <Text style={[s.agentText, { color: H.ink3 }]}>Assign an agent</Text>
              </>
            )}
            <Feather name="chevron-down" size={12} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
          </Pressable>
        ) : null}

        <View style={s.divider} />

        <View style={s.actions}>
          <Pressable style={s.actGhost} onPress={() => go('WebCreateListing', { listingId: p.id })}>
            <Feather name="edit-2" size={11} color={H.ink2} />
            <Text style={s.actGhostText}>Edit</Text>
          </Pressable>
          {status === 'archived' ? (
            <>
              <Pressable style={s.actGhost} onPress={onRestore}>
                <Feather name="rotate-ccw" size={11} color={COLORS.green} />
                <Text style={[s.actGhostText, { color: COLORS.green }]}>Restore</Text>
              </Pressable>
              <Pressable style={s.actIcon} onPress={onDelete} accessibilityLabel="Delete permanently">
                <Feather name="trash-2" size={13} color="#DC2626" />
              </Pressable>
            </>
          ) : status === 'draft' ? (
            <>
              {onPublish ? (
                <Pressable style={s.actGhost} onPress={onPublish} testID={`listing-publish-${p.id}`}>
                  <Feather name="upload-cloud" size={11} color={COLORS.green} />
                  <Text style={[s.actGhostText, { color: COLORS.green }]}>Publish</Text>
                </Pressable>
              ) : null}
            </>
          ) : status === 'active' ? (
            <>
              <Pressable style={[s.actGhost, { backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999 }]} onPress={() => go('WebHostBrowseRenters', { listingId: p.id })}>
                <Feather name="cpu" size={11} color="#C62F28" />
                <Text style={[s.actGhostText, { color: '#C62F28' }]}>π Pi&apos;s Picks</Text>
              </Pressable>
              {TOP_UPS_ENABLED ? (
                <Pressable style={s.actGhost} onPress={() => go('WebListingBoost', { listingId: p.id })}>
                  <Feather name="trending-up" size={11} color={'#111111'} />
                  <Text style={[s.actGhostText, { color: '#111111' }]}>Boost this listing</Text>
                </Pressable>
              ) : null}
              {canFeature ? (
                <Pressable style={s.actGhost} onPress={onToggleFeatured}>
                  <Feather name="star" size={11} color={featured ? COLORS.gold : H.ink2} />
                  <Text style={[s.actGhostText, { color: featured ? COLORS.gold : H.ink2 }]}>
                    {featured ? 'Featured' : 'Feature'}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable style={s.actGhost} onPress={onTogglePause}>
                <Feather name="pause" size={11} color={COLORS.orange} />
                <Text style={[s.actGhostText, { color: COLORS.orange }]}>Pause</Text>
              </Pressable>
              <Pressable style={s.actGhost} onPress={onMarkRented}>
                <Feather name="check" size={11} color={COLORS.green} />
                <Text style={[s.actGhostText, { color: COLORS.green }]}>Rented</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable style={s.actGhost} onPress={onMarkAvailable}>
                <Feather name="refresh-cw" size={11} color={COLORS.green} />
                <Text style={[s.actGhostText, { color: COLORS.green }]}>Resume</Text>
              </Pressable>
            </>
          )}
          {status !== 'archived' ? (
            <Pressable style={s.actIcon} onPress={onArchive} accessibilityLabel="Archive">
              <Feather name="archive" size={13} color={COLORS.archived} />
            </Pressable>
          ) : null}
          <View style={{ position: 'relative' as any, marginLeft: 'auto' as any }}>
            <Pressable style={s.actIcon} onPress={onMenu} accessibilityLabel="More actions">
              <Feather name="more-vertical" size={14} color={H.ink2} />
            </Pressable>
            {menuOpen ? (
              <View style={s.menu}>
                <Pressable style={s.menuItem} onPress={() => { onClose(); go('WebHostListingDetail', { listingId: p.id }); }}>
                  <Feather name="external-link" size={13} color={H.ink2} />
                  <Text style={s.menuText}>View details</Text>
                </Pressable>
                <Pressable style={[s.menuItem, { borderTopWidth: 1, borderTopColor: H.lineLight }]} onPress={onDelete}>
                  <Feather name="trash-2" size={13} color="#DC2626" />
                  <Text style={[s.menuText, { color: '#DC2626' }]}>Delete</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View></Wave2D3Shadow>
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
