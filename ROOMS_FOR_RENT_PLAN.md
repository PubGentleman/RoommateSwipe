# Phase 2 plan: "Rooms for rent" (proposal, nothing built or applied)

Status: plan only. The phase 1 wording fix (branch `room-flow-1214`) is UI-only. Phase 2 needs a database change and Errol's OK.

## Goal
A host renting rooms in one apartment makes **one listing per apartment, never one per room**. Today the host enters one rent, and matching treats it as the total for all open rooms and splits it evenly. Phase 2 lets the host say exactly what each room costs and mark one room as rented without closing the listing.

## Host flow (web + phone)
On the Details step, after "Who lives here now?" shows how many rooms are open, a **Rooms for rent** section appears for Private room / Shared room listings:

1. **Price choice**
   - **Same price for every room**: one "Rent per room" field. The app shows "2 rooms x $1,200 = $2,400 total".
   - **Different price per room**: one rent field per open room (Room 1, Room 2 ...).
   - (Kept for old listings: "Total for all open rooms", which is today's meaning.)
2. **Optional per room**: a name ("Back bedroom"), size in sq ft, and one photo.
3. **My Listings / listing detail**: each room shows Open or Rented, with **Mark as rented** / **Mark as open again**. When the last open room is marked rented, the app asks whether to mark the whole listing as rented.

Renters then see "Rooms for rent: Room 1 $1,200 · Room 2 $1,400" (or "2 rooms, $1,200 each"), plus each room's size and photo if given.

## Database changes (proposed draft: `supabase/drafts/190_rooms_for_rent_PROPOSED_NOT_APPLIED.sql`)
All additive; listings without room rows behave exactly as today.

| Change | Why |
|---|---|
| `listings.room_pricing_mode` TEXT default `'total'`, CHECK in (`total`, `same_per_room`, `per_room`) | Records how the host priced the rooms. |
| `listings.rent_per_room` INTEGER, CHECK 200..50000 | The shared per-room price for `same_per_room`. |
| New table `listing_rooms` (id, listing_id FK ON DELETE CASCADE, position, label, rent, sqft, photo_url, status `open`/`rented`, rented_at, timestamps; UNIQUE(listing_id, position)) | One row per room for rent, with optional size/photo and per-room rented state. |
| RLS on `listing_rooms`: read if the listing is available or you are its host/assigned agent; write only host/assigned agent | Same visibility as the listing. |
| `listings.open_rooms_count` INTEGER + trigger on `listing_rooms` | `rooms_available` is a GENERATED column and cannot read another table, so a separate maintained column counts open rooms. NULL = no room rows = use `rooms_available`. |

Why not change `rooms_available` itself: turning a generated column into a normal one touches the generated `available` column, views and every reader. Adding `open_rooms_count` is reversible.

`listings.rent` stays meaningful for old readers: the app writes `rent` = sum of the **open** room rents (or `rent_per_room` x open rooms). For equal rooms, today's `rent / rooms_available` split still gives the right per-room figure.

## Matcher and Pi changes
- **Open rooms**: `match-groups-to-listings` filters `.gt("rooms_available", 0)` and accepts groups sized `rooms_available - 1` to `rooms_available`. Change to `open = open_rooms_count ?? rooms_available` and apply the same rules to `open`. Same for `agent-pair-group` and `company-pair-group` (`bedroomsNeeded = rooms_available ?? bedrooms`).
- **Pi pricing** (`pi-host-matchmaker`): today `sharePerPerson = rent / max(1, rooms_available || bedrooms)`. New rule:
  - `same_per_room`: share = `rent_per_room`.
  - `per_room`: a single renter fits if **any open room's** rent is within their budget band; a group fits if the sum of the cheapest *group size* open rooms fits the group's budget. The prompt lists each open room's rent instead of "~$X/person".
  - `total` or no room rows: unchanged.
- **Renter-side fit** (`utils/apartmentFit.ts`): room renters compare their budget to the room rent (cheapest open room, or the per-room price) instead of `listings.rent`.
- **Cards**: Explore shows "from $1,200/room" when prices differ.

## Risks
- **Price meaning changes**: old listings store a total; new ones may store per-room prices. If any reader divides a per-room price again, renters see half the real price. Mitigation: always keep `listings.rent` as the open-room total, and gate new logic on `room_pricing_mode`.
- **Deposit cap**: the security deposit is capped at one month's rent. With per-room prices, "one month's rent" for a room renter should be one month of that room, not the total. Needs a product decision.
- **Counting drift**: if `open_rooms_count` and the room rows disagree (trigger failure, manual edits), matching breaks. Mitigation: trigger on every insert/update/delete, plus a check query after rollout.
- **Room count vs formula**: the host could add more room rows than `bedrooms - host - existing roommates`. The wizard must create exactly that many rows and re-sync when bedrooms or "who lives here" change.
- **Photos**: room photos follow the same storage and privacy rules as listing photos (private bucket / signed URLs).
- **Existing "Mark as rented"** works on the whole listing (`is_rented`). Per-room rented must not conflict with it; marking all rooms rented should offer to mark the listing rented.
- **Native builds**: room rows are data only, so web can ship first; the phone needs the same UI in the next approved build (batch builds, Errol's OK).
- **Billing**: no Supabase add-ons or branches; one small table only.

## Suggested phases
1. DB draft reviewed and approved by Errol, applied to preview only.
2. Host wizard "Rooms for rent" section + My Listings per-room rented (web), behind the new columns.
3. Matcher / Pi / apartment fit read the new prices and open-room count.
4. Renter display of rooms, then phone app in the next approved build.
