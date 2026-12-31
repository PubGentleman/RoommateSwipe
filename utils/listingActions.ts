/**
 * Designer R3: one primary action per host listing card, "Edit", and a "More" menu for the rest.
 * Pure so the layout rule can be unit-tested; MyListingsScreen maps ids to handlers.
 */
export type ListingStatus = 'active' | 'paused' | 'rented' | 'archived';
export type ListingActionId =
  | 'pis_picks' | 'boost' | 'pause' | 'mark_rented' | 'mark_available' | 'roommates'
  | 'group_outreach' | 'archive' | 'restore' | 'delete' | 'edit';

export interface ListingAction { id: ListingActionId; label: string; icon: string; destructive?: boolean }

const A: Record<ListingActionId, ListingAction> = {
  pis_picks: { id: 'pis_picks', label: "Pi's Picks", icon: 'cpu' },
  boost: { id: 'boost', label: 'Boost this listing', icon: 'trending-up' },
  pause: { id: 'pause', label: 'Pause', icon: 'pause' },
  mark_rented: { id: 'mark_rented', label: 'Mark rented', icon: 'check' },
  mark_available: { id: 'mark_available', label: 'Mark available', icon: 'refresh-cw' },
  roommates: { id: 'roommates', label: 'Invite existing roommates', icon: 'users' },
  group_outreach: { id: 'group_outreach', label: 'Group outreach', icon: 'mail' },
  archive: { id: 'archive', label: 'Archive', icon: 'archive' },
  restore: { id: 'restore', label: 'Restore', icon: 'rotate-ccw' },
  delete: { id: 'delete', label: 'Delete permanently', icon: 'trash-2', destructive: true },
  edit: { id: 'edit', label: 'Edit', icon: 'edit-2' },
};

export function listingCardActions(status: ListingStatus, opts: { canBoost: boolean; hasExistingRoommates: boolean }) {
  const menu: ListingAction[] = [];
  let primary: ListingAction;
  if (status === 'archived') {
    primary = A.restore;
    menu.push(A.delete);
    return { primary, edit: null as ListingAction | null, menu };
  }
  if (status === 'active') {
    primary = A.pis_picks;
    if (opts.canBoost) menu.push(A.boost);
    menu.push(A.pause, A.mark_rented);
  } else {
    primary = A.mark_available;
    if (status === 'rented') menu.push(A.group_outreach);
  }
  if (opts.hasExistingRoommates) menu.push(A.roommates);
  menu.push(A.archive);
  return { primary, edit: A.edit, menu };
}
