# Web App Button Audit

Exhaustive inventory of every interactive control (`onPress=`) in `screens/web/`.
Scope: web only — `screens/renter/`, `screens/host/`, `screens/shared/` (native iOS/Android) are intentionally untouched.

## Summary

- Files scanned: **120**
- Total `onPress` controls: **490**
- Currently TOAST-ONLY (placeholder `notify()`): **94**
- Currently wired (NAV / STATE / LINK / PROMPT): **396**

## Status legend

- **NAV** — calls `navigation.navigate / goBack / push / replace`. Real navigation.
- **STATE** — mutates local component state (filters, toggles, swipes, message threads, etc.).
- **LINK** — opens an external URL or copies to clipboard via the helpers in `_actions.ts`.
- **PROMPT** — uses `confirmAction` / `promptAction` from `_actions.ts` for a real confirm/edit flow.
- **TOAST-ONLY** — only fires `notify()`. Acceptable as an interim placeholder for low-traffic admin/marketing surfaces, but listed here so future work can wire them. The "Proposed handler" column suggests the right replacement.

## Helpers available in `screens/web/_actions.ts`

- `notify(message)` — toast.
- `confirmAction(message, opts)` — yes/no confirm; resolves to boolean.
- `promptAction(message, defaultValue)` — prompt for text; resolves to string | null.
- `copyToClipboard(text)` — clipboard write + toast.
- `openUrl(url)` — `window.open` w/ noopener.
- `readStoredJson(key, fallback)` / `writeStoredJson(key, value)` — `localStorage` JSON under the `rhome.web.` namespace.

## High-traffic batches wired in this task

- **`WebRoommatesScreen.tsx`** — pass / like / super / message / undo now advance the candidate queue, build a "you liked" rail, and show an empty state with restart. Pi/Why/Ask AI chips return per-candidate text.
- **`WebMessagesScreen.tsx`** — search input filters the list, tab chips actually filter, composer (📎 / 😀 / Send / Enter) appends to per-thread state, header phone/video/info icons fire scoped notifies.
- **`WebChatScreen.tsx`** — Send button + Enter append to local message list; attachment icon adds a placeholder bubble.
- **`WebExploreScreen.tsx`** — listing cards now navigate (was a broken `Listings` route → fixed to `WebHostListingDetail`); search input, quick chips (multi-toggle), type chips (single-select), Filters/AI buttons, top-nav icons, ♡ save toggle, Saved/For-you tabs, map +/- + "Search this area" all wired. Filter pipeline uses `useMemo`.
- **`WebSettingsScreen.tsx`** — toggles persist to `localStorage`. Help/Report/Terms/Privacy navigate to real screens.

## Per-file inventory

### `screens/web/WebAIAssistantScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 122 | WIRED | `() => send(sug)` | — |
| 137 | WIRED | `() => send(sg.l)` | — |
| 157 | WIRED | `() => send()` | — |

### `screens/web/WebActivityFeedScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 27 | STATE | `() => setTab(t)` | — |

### `screens/web/WebAffiliateApplyScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 132 | STATE | `() => setAgree((v) => !v)` | — |
| 138 | WIRED | `onSubmit` | — |

### `screens/web/WebAffiliateDashboardScreen.tsx` (18)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 133 | NAV | `() => { try { navigation.navigate('WebAffiliateApply' as any);` | — |
| 356 | WIRED | `onCopy` | — |
| 361 | WIRED | `() => shareUrl('x')` | — |
| 362 | WIRED | `() => shareUrl('instagram')` | — |
| 363 | WIRED | `() => shareUrl('email')` | — |
| 412 | STATE | `() => setPayoutYear('all')` | — |
| 420 | STATE | `() => setPayoutYear(y)` | — |
| 426 | WIRED | `downloadPayoutsCsv` | — |
| 431 | WIRED | `handleEmailSummary` | — |
| 455 | STATE | `() => setPayoutYear(year)` | — |
| 488 | STATE | `() => setPayoutYear('all')` | — |
| 502 | STATE | `() => setPayoutYear(y)` | — |
| 553 | STATE | `() => togglePayoutExpanded(p)` | — |
| 608 | WIRED | `() => { if (!disabled) handleResendReceipt(p.id);` | — |
| 659 | WIRED | `<inline>` | — |
| 691 | STATE | `() => { if (!disabled) { setPayoutMethod(opt.key as PayoutMethod); setPayoutE...` | — |
| 733 | STATE | `() => { setEditingPayout(false); setPayoutError(null);` | — |
| 738 | WIRED | `<inline>` | — |

### `screens/web/WebAiGroupInviteScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 78 | WIRED | `onAccept` | — |
| 81 | WIRED | `onDecline` | — |

### `screens/web/WebApartmentGroupScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 25 | TOAST-ONLY | `() => notify('Tour request sent to host')` | replace notify() with navigate / state / prompt as appropriate |
| 26 | TOAST-ONLY | `() => notify('Interest expressed')` | replace notify() with navigate / state / prompt as appropriate |
| 32 | TOAST-ONLY | `() => notify('Browse listings to add to your group')` | replace notify() with navigate / state / prompt as appropriate |
| 46 | TOAST-ONLY | `() => notify('Vote recorded')` | replace notify() with navigate / state / prompt as appropriate |
| 47 | TOAST-ONLY | `() => notify('Vote recorded')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebApplicationsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 27 | STATE | `() => setTab(t)` | — |
| 43 | TOAST-ONLY | `() => notify(`Opening application for ${a.listing` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebBackgroundCheckScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 42 | TOAST-ONLY | `() => notify('Background check started. You\'ll be notified when complete.')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebBillingHistoryScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 38 | WIRED | `back` | — |
| 54 | TOAST-ONLY | `() => notify('Manage plan')` | replace notify() with navigate / state / prompt as appropriate |
| 60 | NAV | `() => { try { navigation.navigate('WebPlans' as any);` | — |
| 84 | TOAST-ONLY | `() => notify('View receipt')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebBlockedUsersScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 33 | TOAST-ONLY | `() => { if (confirmAction(`Unblock ${b.name` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebBoostManagementScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 31 | NAV | `() => navigation.navigate('WebPlans')` | — |

### `screens/web/WebBrowseRenterGroupsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 39 | STATE | `() => setActive(c)` | — |
| 87 | TOAST-ONLY | `() => notify(`Reaching out to ${g.name` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebChatScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 44 | NAV | `() => navigation.navigate('WebRenterProfileDetail')` | — |
| 57 | NAV | `() => navigation.navigate('WebHostListingDetail')` | — |
| 71 | STATE | `() => setMsgs((m) => [...m, { id: `${Date.now()` | — |
| 82 | WIRED | `send` | — |

### `screens/web/WebComparativeInsightsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 28 | WIRED | `back` | — |
| 38 | STATE | `() => setSelected(l.id)` | — |

### `screens/web/WebCreateEventScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 122 | NAV | `() => { try { navigation.goBack();` | — |
| 142 | STATE | `() => setType(t.id)` | — |
| 200 | STATE | `() => setPub((v) => !v)` | — |
| 214 | WIRED | `back` | — |
| 218 | TOAST-ONLY | `() => { if (!canContinue()) { notify('Fill in required fields first'); return;` | replace notify() with navigate / state / prompt as appropriate |
| 220 | WIRED | `submit` | — |

### `screens/web/WebCreateListingScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 61 | STATE | `() => setPropType(t)` | — |
| 70 | STATE | `() => setRoomType(k as any)` | — |
| 139 | STATE | `() => togglePick(a)` | — |
| 212 | STATE | `() => setStep(Math.max(0, step - 1))` | — |
| 213 | STATE | `() => setStep(Math.min(STEPS.length - 1, step + 1))` | — |

### `screens/web/WebDownloadDataScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 25 | WIRED | `onRequest` | — |

### `screens/web/WebEventDetailScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 122 | NAV | `() => { try { navigation.goBack();` | — |
| 142 | NAV | `() => { try { navigation.goBack();` | — |
| 230 | WIRED | `onPost` | — |
| 240 | WIRED | `() => onRsvp('maybe')` | — |
| 241 | WIRED | `() => onRsvp('not_going')` | — |
| 242 | WIRED | `() => onRsvp('going')` | — |

### `screens/web/WebEventsScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 84 | WIRED | `() => go('WebCreateEvent')` | — |
| 88 | STATE | `() => setTab('discover')` | — |
| 91 | STATE | `() => setTab('mine')` | — |
| 114 | WIRED | `() => go('WebEventDetail', { id: e.id` | — |
| 132 | WIRED | `() => onRsvp(e.id)` | — |
| 150 | WIRED | `() => go('WebEventDetail', { id: e.id` | — |

### `screens/web/WebExploreScreen.tsx` (13)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 83 | WIRED | `openNotifications` | — |
| 84 | WIRED | `openProfile` | — |
| 97 | WIRED | `openFilters` | — |
| 98 | WIRED | `openAi` | — |
| 102 | STATE | `() => toggleQuick(f)` | — |
| 106 | WIRED | `openFilters` | — |
| 110 | STATE | `() => setActiveType(f)` | — |
| 120 | STATE | `() => setTab(t)` | — |
| 135 | WIRED | `() => onCardPress(l.id)` | — |
| 140 | STATE | `(e) => { e.stopPropagation(); toggleSaved(l.id);` | — |
| 181 | STATE | `() => setMapZoom((z) => Math.min(z + 1, 8))` | — |
| 182 | STATE | `() => setMapZoom((z) => Math.max(z - 1, 1))` | — |
| 184 | STATE | `() => setSearch('')` | — |

### `screens/web/WebForgotPasswordScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 28 | WIRED | `onSend` | — |
| 29 | WIRED | `onBack` | — |

### `screens/web/WebGroupApartmentSuggestionsScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 156 | WIRED | `() => onVote('yes')` | — |
| 164 | WIRED | `() => onVote('maybe')` | — |
| 172 | WIRED | `() => onVote('no')` | — |
| 238 | WIRED | `back` | — |

### `screens/web/WebGroupInfoScreen.tsx` (9)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 57 | WIRED | `() => onChange(!value)` | — |
| 86 | WIRED | `back` | — |
| 135 | TOAST-ONLY | `() => notify('Invite sent')` | use copyToClipboard / openUrl |
| 156 | TOAST-ONLY | `() => notify(`Promoted ${m.name` | replace notify() with navigate / state / prompt as appropriate |
| 159 | TOAST-ONLY | `() => notify(`Removed ${m.name` | wrap in confirmAction() then update state |
| 181 | STATE | `() => { notify(`Liked ${l.name` | — |
| 187 | STATE | `() => { notify('Dismissed'); setLikers((cur) => cur.filter((x) => x.name !== ...` | — |
| 204 | WIRED | `onCopy` | — |
| 235 | TOAST-ONLY | `() => notify('Leave group requested')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebGroupInviteScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 62 | WIRED | `onAccept` | — |
| 65 | WIRED | `onDecline` | — |

### `screens/web/WebGroupMatchesScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 101 | WIRED | `back` | — |
| 112 | STATE | `() => setTab(k as Tab)` | — |
| 129 | STATE | `() => setSort(k as Sort)` | — |
| 223 | TOAST-ONLY | `() => notify(`Unlock group ${g.id` | replace notify() with navigate / state / prompt as appropriate |
| 231 | TOAST-ONLY | `() => notify('Message group')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebGroupOutreachScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 61 | WIRED | `back` | — |
| 91 | STATE | `toggleAll` | — |
| 103 | STATE | `() => toggle(g.id, g.contacted)` | — |
| 143 | STATE | `() => setPkg(p.count)` | — |
| 165 | TOAST-ONLY | `() => notify(`Send to ${selectedCount` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebGroupSetupScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 66 | STATE | `() => setStep(step - 1)` | — |
| 68 | NAV | `() => setStep(step + 1)` | — |

### `screens/web/WebGroupsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 83 | STATE | `() => setGroupTab(t)` | — |

### `screens/web/WebHostAnalyticsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 21 | STATE | `() => setRange(r)` | — |

### `screens/web/WebHostDashboardScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 67 | WIRED | `() => go('WebHostListingDetail')` | — |
| 88 | WIRED | `() => go('WebCreateListing')` | — |
| 89 | WIRED | `() => go('WebHostAnalytics')` | — |
| 90 | WIRED | `() => go('WebBrowseRenterGroups')` | — |
| 96 | WIRED | `() => go('WebMyListings')` | — |

### `screens/web/WebHostInquiriesScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 24 | STATE | `() => setTab(t)` | — |
| 43 | NAV | `() => navigation.navigate('WebMessages')` | — |
| 44 | TOAST-ONLY | `() => { if (confirmAction(`Decline inquiry from ${i.name` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebHostListingDetailScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 40 | TOAST-ONLY | `() => notify('Opening photo gallery')` | replace notify() with navigate / state / prompt as appropriate |
| 45 | TOAST-ONLY | `() => notify('Opening photo gallery')` | replace notify() with navigate / state / prompt as appropriate |
| 78 | WIRED | `() => go('Main', { screen: 'Chat'` | — |
| 121 | TOAST-ONLY | `() => notify('Shared with your group')` | use copyToClipboard / openUrl |
| 122 | TOAST-ONLY | `() => notify('Added to shortlist')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebHostOnboardingScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 50 | STATE | `() => setPicked(t.key)` | — |
| 93 | WIRED | `back` | — |
| 94 | WIRED | `cont` | — |

### `screens/web/WebHostPublicProfileScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 33 | NAV | `() => navigation.navigate('WebMessages')` | — |

### `screens/web/WebHostReviewsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 25 | NAV | `() => navigation.navigate('WebWriteTestimonial')` | — |

### `screens/web/WebInquiryTrendsScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 50 | WIRED | `back` | — |
| 64 | STATE | `() => setPeriod(key as Period)` | — |
| 138 | TOAST-ONLY | `() => notify(`Open ${row.title` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebInterestedUsersScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 23 | STATE | `() => setTab(t)` | — |
| 39 | NAV | `() => navigation.navigate('WebRenterProfileDetail')` | — |

### `screens/web/WebInviteFriendsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 21 | WIRED | `onCopy` | — |
| 22 | WIRED | `onShare` | — |

### `screens/web/WebInviteRoommatesScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 33 | WIRED | `back` | — |
| 104 | TOAST-ONLY | `() => notify('Share invite link')` | use copyToClipboard / openUrl |
| 110 | TOAST-ONLY | `() => notify('Link copied')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebJoinRequestsScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 135 | WIRED | `() => onDecide('declined')` | — |
| 138 | WIRED | `() => onDecide('approved')` | — |
| 157 | WIRED | `back` | — |

### `screens/web/WebJoinTeamScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 49 | WIRED | `join` | — |
| 54 | WIRED | `goBack` | — |
| 64 | NAV | `() => { try { navigation.navigate('WebAgentDashboard' as any);` | — |
| 77 | WIRED | `goBack` | — |

### `screens/web/WebLifestyleQuestionsScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 106 | STATE | `() => setAnswers((prev) => ({ ...prev, [q.id]: prev[q.id] === o.v ? '' : o.v` | — |
| 122 | NAV | `() => { try { navigation.goBack();` | — |
| 123 | WIRED | `onSave` | — |

### `screens/web/WebListingBoostScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 33 | STATE | `() => setPick(p.id)` | — |
| 44 | WIRED | `onConfirm` | — |

### `screens/web/WebListingGroupsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 41 | WIRED | `back` | — |
| 74 | WIRED | `() => onRequest(g)` | — |

### `screens/web/WebListingPerformanceScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 29 | WIRED | `back` | — |
| 62 | STATE | `() => setPeriod(key as Period)` | — |
| 130 | TOAST-ONLY | `() => notify('Boost flow opens')` | replace notify() with navigate / state / prompt as appropriate |
| 141 | TOAST-ONLY | `() => notify('Compare to area opens')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebLoginScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 66 | TOAST-ONLY | `() => notify('Reset link will be sent to your email')` | replace notify() with navigate / state / prompt as appropriate |
| 69 | WIRED | `onLogin` | — |
| 79 | TOAST-ONLY | `() => notify('Google sign-in coming soon')` | replace notify() with navigate / state / prompt as appropriate |
| 80 | TOAST-ONLY | `() => notify('Apple sign-in coming soon')` | replace notify() with navigate / state / prompt as appropriate |
| 84 | WIRED | `goSignup` | — |

### `screens/web/WebMatchPrioritiesScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 61 | STATE | `() => setW(f.key, n)` | — |

### `screens/web/WebMessagesScreen.tsx` (8)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 80 | STATE | `() => setTab(t)` | — |
| 112 | STATE | `() => setActive(c.id)` | — |
| 153 | TOAST-ONLY | `() => notify(`Calling ${activeConv.name` | replace notify() with navigate / state / prompt as appropriate |
| 154 | TOAST-ONLY | `() => notify(`Starting video call with ${activeConv.name` | replace notify() with navigate / state / prompt as appropriate |
| 155 | TOAST-ONLY | `() => notify(`Conversation with ${activeConv.name` | replace notify() with navigate / state / prompt as appropriate |
| 181 | TOAST-ONLY | `() => notify('Attachments coming soon')` | replace notify() with navigate / state / prompt as appropriate |
| 192 | STATE | `() => setDraft((d) => d + ' 😀')` | — |
| 193 | WIRED | `send` | — |

### `screens/web/WebMyGroupScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 36 | TOAST-ONLY | `() => notify('Invite link copied to clipboard')` | use copyToClipboard / openUrl |
| 37 | NAV | `() => navigation.navigate('WebGroupSetup')` | — |
| 43 | STATE | `() => setTab(t)` | — |
| 84 | NAV | `() => navigation.navigate('WebExplore')` | — |
| 98 | TOAST-ONLY | `() => notify('Tour request sent')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebMyInterestsScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 137 | STATE | `() => setTab(t)` | — |
| 184 | WIRED | `() => onPass(p)` | — |
| 185 | WIRED | `() => onAccept(p)` | — |
| 196 | NAV | `() => { try { navigation.navigate('WebRoommates' as any);` | — |

### `screens/web/WebMyListingsScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 27 | WIRED | `() => go('WebCreateListing')` | — |
| 33 | STATE | `() => setActive(t)` | — |
| 39 | STATE | `() => setView('list')` | — |
| 40 | STATE | `() => setView('grid')` | — |
| 73 | WIRED | `() => go('WebHostListingDetail')` | — |
| 74 | TOAST-ONLY | `() => notify(`Options for ${r.name` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebMyReportsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 21 | TOAST-ONLY | `() => notify('Use the report button on a profile or message to file a new rep...` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebNewGroupScreen.tsx` (8)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 52 | WIRED | `back` | — |
| 54 | WIRED | `onCreate` | — |
| 131 | STATE | `() => setInviteType(t)` | — |
| 157 | WIRED | `onAddInvite` | — |
| 163 | STATE | `() => setCouple((v) => !v)` | — |
| 184 | WIRED | `() => onRemoveInvite(i.id)` | — |
| 201 | TOAST-ONLY | `() => notify('Search opens listings picker')` | replace notify() with navigate / state / prompt as appropriate |
| 220 | WIRED | `onCreate` | — |

### `screens/web/WebOnboardingScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 50 | WIRED | `finish` | — |
| 78 | WIRED | `next` | — |

### `screens/web/WebOpenGroupsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 36 | TOAST-ONLY | `() => notify(`Request sent to ${g.name` | replace notify() with navigate / state / prompt as appropriate |
| 37 | TOAST-ONLY | `() => notify(`Opening ${g.name` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebPaymentScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 47 | NAV | `() => { notify('Payment confirmed'); try { navigation.goBack();` | — |

### `screens/web/WebPiAutoMatchSettingsScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 28 | WIRED | `() => onChange(o)` | — |
| 46 | WIRED | `onPress` | — |
| 103 | WIRED | `back` | — |
| 140 | STATE | `() => { setEnabled(!enabled); notify(enabled ? 'Auto-Match disabled' : 'Auto-...` | — |
| 179 | WIRED | `upgrade` | — |

### `screens/web/WebPiGroupDetailScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 185 | WIRED | `back` | — |
| 263 | WIRED | `onIntro` | — |
| 266 | WIRED | `onMatch` | — |
| 269 | WIRED | `onRelease` | — |

### `screens/web/WebPiGroupsScreen.tsx` (8)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 207 | WIRED | `onClaim` | — |
| 210 | WIRED | `onDetails` | — |
| 217 | WIRED | `onContact` | — |
| 220 | WIRED | `onDetails` | — |
| 226 | WIRED | `onWatch` | — |
| 271 | TOAST-ONLY | `() => notify('Opening plans')` | replace notify() with navigate / state / prompt as appropriate |
| 276 | TOAST-ONLY | `() => notify(`${b.label` | replace notify() with navigate / state / prompt as appropriate |
| 295 | TOAST-ONLY | `() => notify('Sort options')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebPiInviteScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 151 | WIRED | `onExtend` | — |
| 199 | WIRED | `onDecline` | — |
| 202 | WIRED | `onAccept` | — |

### `screens/web/WebPiReplacementVoteScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 133 | WIRED | `onApprove` | — |
| 136 | WIRED | `onPass` | — |
| 196 | WIRED | `back` | — |
| 221 | WIRED | `onDissolve` | — |

### `screens/web/WebPlansScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 25 | STATE | `() => setBilling(b)` | — |
| 37 | STATE | `() => setSelected(p.id)` | — |
| 50 | STATE | `() => setSelected(p.id)` | — |
| 57 | NAV | `() => navigation.navigate('WebPayment')` | — |

### `screens/web/WebProfileQuestionnaireScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 20 | STATE | `() => setSection(sec)` | — |
| 39 | NAV | `() => { notify('Profile saved'); try { navigation.goBack();` | — |
| 40 | NAV | `() => { try { navigation.goBack();` | — |

### `screens/web/WebProfileScreen.tsx` (10)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 34 | TOAST-ONLY | `() => notify('Cover photo upload coming soon')` | replace notify() with navigate / state / prompt as appropriate |
| 47 | WIRED | `goEdit` | — |
| 104 | TOAST-ONLY | `() => notify('Upload coming soon')` | replace notify() with navigate / state / prompt as appropriate |
| 132 | WIRED | `() => go('WebTestimonials')` | — |
| 133 | WIRED | `() => go('WebMyInterests')` | — |
| 134 | WIRED | `() => go('WebLifestyleQuestions')` | — |
| 135 | WIRED | `() => go('WebAffiliateDashboard')` | — |
| 157 | WIRED | `() => go('Profile', { screen: 'EditProfile'` | — |
| 163 | WIRED | `() => go('Profile', { screen: 'ManageSubscription'` | — |
| 176 | WIRED | `onPress` | — |

### `screens/web/WebProfileViewsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 24 | NAV | `() => navigation.navigate('WebPlans')` | — |

### `screens/web/WebPromoteAdminScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 31 | WIRED | `back` | — |
| 47 | STATE | `() => setSelected(m.id)` | — |
| 71 | WIRED | `confirm` | — |

### `screens/web/WebPropertyReviewsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 25 | NAV | `() => navigation.navigate('WebWriteTestimonial')` | — |

### `screens/web/WebRedeemPromoScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 37 | WIRED | `apply` | — |

### `screens/web/WebRenterGroupDetailScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 67 | WIRED | `back` | — |
| 106 | WIRED | `compose` | — |
| 174 | TOAST-ONLY | `() => notify('Report member')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebRenterProfileDetailScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 26 | NAV | `() => navigation.navigate('WebMessages')` | — |
| 27 | TOAST-ONLY | `() => notify('Added to your group')` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/WebRenterReviewsScreen.tsx` (19)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 286 | STATE | `() => setTab(t.k)` | — |
| 333 | STATE | `() => { setReplying(r.id); setReplyText('');` | — |
| 335 | WIRED | `() => onReport(r.id)` | — |
| 341 | STATE | `() => { setReplying(null); setReplyText('');` | — |
| 342 | WIRED | `() => onReply(r.id)` | — |
| 486 | WIRED | `() => onStartCompose(h)` | — |
| 501 | WIRED | `() => onSetRating(n)` | — |
| 521 | WIRED | `() => onToggleTag(t)` | — |
| 530 | WIRED | `onCancelCompose` | — |
| 534 | WIRED | `onSubmit` | — |
| 569 | WIRED | `() => onSetEditRating(n)` | — |
| 589 | WIRED | `() => onToggleEditTag(t)` | — |
| 598 | WIRED | `onCancelEdit` | — |
| 602 | WIRED | `() => onSaveEdit(r.id)` | — |
| 625 | WIRED | `() => onReportReply(r.id)` | — |
| 638 | WIRED | `() => onStartEdit(r)` | — |
| 644 | WIRED | `() => onAskDelete(r.id)` | — |
| 653 | WIRED | `() => onConfirmDelete(r.id)` | — |
| 659 | WIRED | `() => onAskDelete(null)` | — |

### `screens/web/WebRequestJoinGroupScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 65 | WIRED | `back` | — |
| 121 | WIRED | `onSend` | — |
| 125 | WIRED | `back` | — |

### `screens/web/WebRevenueOverviewScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 43 | WIRED | `back` | — |
| 57 | STATE | `() => setPeriod(key as Period)` | — |

### `screens/web/WebRoommatesScreen.tsx` (10)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 109 | STATE | `() => { setIndex(0); setHistory([]); setLiked([]);` | — |
| 132 | TOAST-ONLY | `() => notify(`Pi insights: ${current.match` | replace notify() with navigate / state / prompt as appropriate |
| 154 | TOAST-ONLY | `() => notify(`Why this match? Pi compared lifestyle, schedule, and budget ove...` | replace notify() with navigate / state / prompt as appropriate |
| 158 | TOAST-ONLY | `() => notify(`Ask AI about ${current.name` | replace notify() with navigate / state / prompt as appropriate |
| 170 | WIRED | `onUndo` | — |
| 174 | WIRED | `onPass` | — |
| 177 | WIRED | `onSuper` | — |
| 180 | WIRED | `onMessage` | — |
| 183 | WIRED | `onLike` | — |
| 241 | WIRED | `() => go('Profile', { screen: 'ManageSubscription'` | — |

### `screens/web/WebSavedSearchesScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 38 | NAV | `() => navigation.navigate('WebExplore')` | — |
| 39 | TOAST-ONLY | `() => notify(`Edit "${s.name` | use promptAction() then update state |
| 40 | TOAST-ONLY | `() => { if (confirmAction(`Delete "${s.name` | wrap in confirmAction() then update state |

### `screens/web/WebSettingsScreen.tsx` (22)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 32 | STATE | `onPress` | — |
| 52 | WIRED | `onPress` | — |
| 94 | WIRED | `() => go('Profile', { screen: 'EditProfile'` | — |
| 95 | TOAST-ONLY | `() => notify('Email change requires verification')` | replace notify() with navigate / state / prompt as appropriate |
| 96 | TOAST-ONLY | `() => notify('Verification code sent')` | replace notify() with navigate / state / prompt as appropriate |
| 97 | TOAST-ONLY | `() => notify('Password reset email sent')` | replace notify() with navigate / state / prompt as appropriate |
| 103 | WIRED | `() => flip('pushNotifs')` | — |
| 104 | WIRED | `() => flip('emailUpdates')` | — |
| 105 | WIRED | `() => flip('matchAlerts')` | — |
| 106 | WIRED | `() => flip('groupActivity')` | — |
| 107 | WIRED | `() => flip('hostMessages')` | — |
| 113 | WIRED | `() => flip('showInSearch')` | — |
| 114 | WIRED | `() => flip('showOnline')` | — |
| 115 | WIRED | `() => flip('readReceipts')` | — |
| 133 | WIRED | `() => go('Profile', { screen: 'ManageSubscription'` | — |
| 134 | WIRED | `onCancelPlan` | — |
| 142 | WIRED | `() => go('WebContact')` | — |
| 143 | WIRED | `() => go('WebContact')` | — |
| 144 | WIRED | `() => go('WebTermsOfService')` | — |
| 145 | WIRED | `() => go('WebPrivacyPolicy')` | — |
| 152 | WIRED | `onLogoutAll` | — |
| 153 | WIRED | `onDelete` | — |

### `screens/web/WebSharedMediaScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 31 | WIRED | `back` | — |

### `screens/web/WebSignUpScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 91 | STATE | `() => setRole(r.key)` | — |
| 103 | WIRED | `onContinue` | — |

### `screens/web/WebTeamManagementScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 27 | TOAST-ONLY | `() => notify('Invite link copied — share with your teammate')` | use copyToClipboard / openUrl |
| 41 | TOAST-ONLY | `() => notify(`Manage ${m.name` | replace notify() with navigate / state / prompt as appropriate |
| 59 | TOAST-ONLY | `() => notify(`Invite resent to ${p.email` | use copyToClipboard / openUrl |
| 60 | TOAST-ONLY | `() => notify(`Invite revoked for ${p.email` | use copyToClipboard / openUrl |

### `screens/web/WebTestimonialsScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 126 | NAV | `() => { try { navigation.navigate('WebWriteTestimonial' as any);` | — |
| 138 | STATE | `() => setTab(t)` | — |
| 172 | STATE | `() => setStatus(r.id, 'approved')` | — |
| 173 | STATE | `() => setStatus(r.id, 'hidden')` | — |
| 176 | STATE | `() => setStatus(r.id, 'hidden')` | — |
| 178 | STATE | `() => setStatus(r.id, 'approved')` | — |

### `screens/web/WebVerificationPendingScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 20 | WIRED | `onOpen` | — |
| 21 | WIRED | `onResend` | — |

### `screens/web/WebVerificationScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 58 | TOAST-ONLY | `() => notify('Verification code sent')` | replace notify() with navigate / state / prompt as appropriate |
| 73 | TOAST-ONLY | `() => notify('Opening Plaid verification')` | replace notify() with navigate / state / prompt as appropriate |
| 74 | TOAST-ONLY | `() => notify('Upload ID')` | replace notify() with navigate / state / prompt as appropriate |
| 96 | TOAST-ONLY | `() => notify('Background check checkout')` | replace notify() with navigate / state / prompt as appropriate |
| 131 | WIRED | `() => { /* no-op */` | — |

### `screens/web/WebWhatAreYouLookingForScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 33 | STATE | `() => setPick(p.id)` | — |
| 62 | WIRED | `() => nav.goBack?.()` | — |
| 63 | WIRED | `() => nav.goBack?.()` | — |

### `screens/web/WebWhoLikedMeScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 35 | NAV | `() => navigation.navigate('WebPlans')` | — |

### `screens/web/WebWriteTestimonialScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 35 | STATE | `() => setRating(n)` | — |
| 46 | STATE | `() => toggle(t)` | — |
| 67 | WIRED | `goBack` | — |
| 69 | WIRED | `onSubmit` | — |

### `screens/web/_shell.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 117 | WIRED | `disabled ? undefined : onPress` | — |

### `screens/web/agent/WebAgentAIPairingScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 35 | WIRED | `back` | — |
| 127 | WIRED | `() => { try { nav.navigate('WebAgentGroupDetail' as any);` | — |
| 128 | WIRED | `() => { try { nav.goBack();` | — |

### `screens/web/agent/WebAgentBrowseRentersScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 44 | STATE | `() => setArea(a)` | — |
| 52 | STATE | `() => setBudget(b)` | — |
| 100 | WIRED | `onPress` | — |

### `screens/web/agent/WebAgentBuildGroupScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 111 | STATE | `() => toggle(r.i)` | — |

### `screens/web/agent/WebAgentChatScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 41 | STATE | `() => setActive(c.id)` | — |

### `screens/web/agent/WebAgentDashboardScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 96 | WIRED | `() => go('WebAgentBuildGroup')` | — |
| 97 | WIRED | `() => go('WebAgentBrowseRenters')` | — |
| 98 | WIRED | `() => go('WebAgentShortlists')` | — |
| 106 | WIRED | `() => go('WebAgentRevenue')` | — |
| 107 | WIRED | `() => go('WebAgentRevenue')` | — |
| 118 | WIRED | `() => go('WebAgentGroupDetail')` | — |

### `screens/web/agent/WebAgentGroupDetailScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 58 | WIRED | `() => { try { nav.goBack();` | — |
| 187 | WIRED | `() => { try { nav.navigate('WebAgentChat' as any);` | — |

### `screens/web/agent/WebAgentGroupsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 38 | STATE | `() => setFilter(f)` | — |

### `screens/web/agent/WebAgentOnboardingScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 43 | STATE | `() => setOpen(!open)` | — |
| 50 | STATE | `() => { setState(st.v); setOpen(false);` | — |
| 83 | WIRED | `() => { try { nav.navigate('WebAgentDashboard' as any);` | — |

### `screens/web/agent/WebAgentRevenueScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 36 | STATE | `() => setPeriod(i)` | — |

### `screens/web/agent/WebAgentShortlistsScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 44 | STATE | `() => setActive(g.id)` | — |

### `screens/web/agent/_shell.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 58 | WIRED | `onPress` | — |
| 101 | WIRED | `() => go(it.key)` | — |
| 113 | WIRED | `() => go(it.key)` | — |
| 125 | WIRED | `() => go(it.key)` | — |
| 128 | WIRED | `switchToRenter` | — |
| 212 | WIRED | `onPress` | — |

### `screens/web/company/WebAssignListingsScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 47 | WIRED | `back` | — |
| 62 | STATE | `() => toggle(l.id)` | — |

### `screens/web/company/WebCompanyAIPairScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 61 | WIRED | `() => nav.navigate('WebCompanyPipeline' as any)` | — |
| 69 | WIRED | `askPi` | — |
| 119 | TOAST-ONLY | `() => notify(`Match invitation sent to ${PI_PICK.group` | replace notify() with navigate / state / prompt as appropriate |
| 120 | TOAST-ONLY | `() => notify(`Open ${PI_PICK.group` | replace notify() with navigate / state / prompt as appropriate |
| 160 | TOAST-ONLY | `() => notify(`Invitation sent to ${c.group` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/company/WebCompanyBrowseRentersScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 56 | TOAST-ONLY | `() => notify('Saved this search')` | persist via writeStoredJson |
| 67 | TOAST-ONLY | `() => notify('Pi will suggest 5 best-fit renters')` | replace notify() with navigate / state / prompt as appropriate |
| 73 | STATE | `() => setFilter(f)` | — |
| 119 | TOAST-ONLY | `() => notify(`${r.name` | replace notify() with navigate / state / prompt as appropriate |
| 120 | TOAST-ONLY | `() => notify(`Open ${r.name` | replace notify() with navigate / state / prompt as appropriate |
| 121 | TOAST-ONLY | `() => notify(`Message ${r.name` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/company/WebCompanyDashboardScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 107 | TOAST-ONLY | `() => notify('Open assignment modal')` | replace notify() with navigate / state / prompt as appropriate |
| 113 | WIRED | `() => nav.navigate('WebCompanyPipeline' as any)` | — |
| 126 | TOAST-ONLY | `() => notify(`Open inquiry for ${q.unit` | replace notify() with navigate / state / prompt as appropriate |
| 143 | TOAST-ONLY | `() => notify('Reminder sent to agent')` | replace notify() with navigate / state / prompt as appropriate |
| 181 | WIRED | `() => nav.navigate('WebCompanyAIPair' as any)` | — |
| 222 | WIRED | `() => nav.navigate('WebCompanyGroups' as any)` | — |

### `screens/web/company/WebCompanyGroupsScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 107 | STATE | `() => setTab(t.k)` | — |
| 180 | WIRED | `() => decline(inv.group)` | — |
| 181 | TOAST-ONLY | `() => notify(`Message ${inv.group` | replace notify() with navigate / state / prompt as appropriate |
| 182 | WIRED | `() => accept(inv.group)` | — |

### `screens/web/company/WebCompanyListingsScreen.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 51 | TOAST-ONLY | `() => notify('Open bulk import')` | replace notify() with navigate / state / prompt as appropriate |
| 52 | WIRED | `onAdd` | — |
| 68 | STATE | `() => setFilter(f)` | — |
| 109 | WIRED | `() => onView(l.name)` | — |
| 110 | WIRED | `() => onEdit(l.name)` | — |
| 111 | WIRED | `() => onDelete(l.name)` | — |

### `screens/web/company/WebCompanyMessagesScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 45 | STATE | `() => setActive(t.id)` | — |
| 92 | WIRED | `send` | — |

### `screens/web/company/WebCompanyOnboardingScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 109 | STATE | `() => setSize(s)` | — |
| 124 | STATE | `() => setType(t.v)` | — |
| 153 | TOAST-ONLY | `() => notify('Returning to step 1')` | replace notify() with navigate / state / prompt as appropriate |
| 155 | TOAST-ONLY | `() => notify('Progress saved')` | persist via writeStoredJson |
| 156 | WIRED | `cont` | — |

### `screens/web/company/WebCompanyPipelineScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 122 | TOAST-ONLY | `() => notify(`Open lease for ${card.title` | replace notify() with navigate / state / prompt as appropriate |
| 125 | WIRED | `onAIPair` | — |
| 126 | TOAST-ONLY | `() => notify(`Open ${card.title` | replace notify() with navigate / state / prompt as appropriate |
| 127 | TOAST-ONLY | `() => notify(`Reassign ${card.title` | replace notify() with navigate / state / prompt as appropriate |
| 164 | WIRED | `goAI` | — |

### `screens/web/company/WebCompanyProfileScreen.tsx` (5)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 19 | TOAST-ONLY | `() => notify('Open your public page')` | replace notify() with navigate / state / prompt as appropriate |
| 20 | TOAST-ONLY | `() => notify('Profile updated')` | use promptAction() then update state |
| 38 | TOAST-ONLY | `() => notify('Upload a new logo')` | replace notify() with navigate / state / prompt as appropriate |
| 54 | TOAST-ONLY | `() => notify('Add a specialty')` | replace notify() with navigate / state / prompt as appropriate |
| 100 | TOAST-ONLY | `() => notify(`Add ${v.l` | replace notify() with navigate / state / prompt as appropriate |

### `screens/web/company/WebCompanyRevenueScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 75 | TOAST-ONLY | `() => notify('CSV exported')` | replace notify() with navigate / state / prompt as appropriate |
| 76 | TOAST-ONLY | `() => notify('Open billing statements')` | replace notify() with navigate / state / prompt as appropriate |
| 89 | STATE | `() => setPeriod(t.k)` | — |

### `screens/web/company/WebCompanySettingsScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 70 | WIRED | `save` | — |
| 94 | TOAST-ONLY | `() => notify('Open billing portal')` | replace notify() with navigate / state / prompt as appropriate |
| 95 | TOAST-ONLY | `() => notify('Showing past invoices')` | replace notify() with navigate / state / prompt as appropriate |
| 104 | WIRED | `onDelete` | — |

### `screens/web/company/WebCompanyTeamScreen.tsx` (12)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 49 | WIRED | `onEdit` | — |
| 76 | STATE | `() => setShowInvite(true)` | — |
| 93 | TOAST-ONLY | `() => notify('Add more seats to your Pro Plan')` | replace notify() with navigate / state / prompt as appropriate |
| 149 | WIRED | `() => onEditMember(a.name)` | — |
| 167 | WIRED | `() => onResend(p.email)` | — |
| 168 | WIRED | `() => onCancel(p.email)` | — |
| 194 | STATE | `() => setShowInvite(false)` | — |
| 195 | WIRED | `(e) => e.stopPropagation()` | — |
| 198 | STATE | `() => setShowInvite(false)` | — |
| 214 | STATE | `() => setInviteRole(r)` | — |
| 224 | STATE | `() => setShowInvite(false)` | — |
| 225 | WIRED | `sendInvite` | — |

### `screens/web/company/_shell.tsx` (7)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 67 | WIRED | `onPress` | — |
| 116 | WIRED | `() => go(it.key)` | — |
| 122 | WIRED | `() => go(it.key)` | — |
| 128 | WIRED | `() => go(it.key)` | — |
| 130 | WIRED | `switchToRenter` | — |
| 201 | WIRED | `onPress` | — |
| 291 | WIRED | `back` | — |

### `screens/web/host/_shell.tsx` (6)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 57 | WIRED | `onPress` | — |
| 93 | WIRED | `() => go(it.key)` | — |
| 99 | WIRED | `() => go(it.key)` | — |
| 105 | WIRED | `() => go(it.key)` | — |
| 107 | WIRED | `switchToRenter` | — |
| 168 | WIRED | `onPress` | — |

### `screens/web/marketing/WebAboutScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 116 | WIRED | `() => go('WebContact')` | — |
| 124 | WIRED | `() => go('WebDownload')` | — |

### `screens/web/marketing/WebContactScreen.tsx` (4)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 79 | STATE | `() => setShowSubj((v) => !v)` | — |
| 86 | STATE | `() => { setSubject(s); setShowSubj(false);` | — |
| 97 | WIRED | `submit` | — |
| 124 | WIRED | `() => q.target ? go(q.target) : null` | — |

### `screens/web/marketing/WebDownloadScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 76 | WIRED | `sendLink` | — |

### `screens/web/marketing/WebFAQScreen.tsx` (2)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 44 | STATE | `() => setOpen((v) => !v)` | — |
| 105 | WIRED | `() => go('WebContact')` | — |

### `screens/web/marketing/WebHomeScreen.tsx` (3)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 45 | WIRED | `() => go('WebDownload')` | — |
| 46 | WIRED | `() => go('WebHowItWorks')` | — |
| 99 | WIRED | `() => go('WebDownload')` | — |

### `screens/web/marketing/WebHowItWorksScreen.tsx` (1)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 150 | WIRED | `() => go('WebDownload')` | — |

### `screens/web/marketing/WebPricingScreen.tsx` (10)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 28 | WIRED | `onCta` | — |
| 97 | STATE | `() => setAnnual(false)` | — |
| 100 | STATE | `() => setAnnual(true)` | — |
| 159 | WIRED | `() => go('WebSignUp')` | — |
| 160 | WIRED | `() => go('WebSignUp')` | — |
| 161 | WIRED | `() => go('WebSignUp')` | — |
| 162 | WIRED | `() => go('WebContact')` | — |
| 172 | WIRED | `() => go('WebFAQ')` | — |
| 173 | WIRED | `() => go('WebContact')` | — |
| 196 | WIRED | `onPress` | — |

### `screens/web/marketing/_shell.tsx` (16)

| Line | Status | Handler | Proposed handler (if TOAST-ONLY) |
|-----:|:-------|:--------|:---------------------------------|
| 53 | WIRED | `() => go('WebHome')` | — |
| 60 | WIRED | `() => go(it.key)` | — |
| 68 | WIRED | `() => go('Login')` | — |
| 71 | WIRED | `() => go('WebSignUp')` | — |
| 95 | WIRED | `() => go('WebHowItWorks')` | — |
| 96 | WIRED | `() => go('WebDownload')` | — |
| 97 | WIRED | `() => go('WebPricing')` | — |
| 101 | WIRED | `() => go('WebAbout')` | — |
| 102 | WIRED | `() => go('WebFAQ')` | — |
| 103 | WIRED | `() => go('WebContact')` | — |
| 107 | WIRED | `() => go('WebPrivacyPolicy')` | — |
| 108 | WIRED | `() => go('WebTermsOfService')` | — |
| 109 | WIRED | `() => go('WebPrivacyPolicy')` | — |
| 129 | WIRED | `onPress` | — |
| 230 | WIRED | `onPress` | — |
| 343 | WIRED | `onPress` | — |

## Out-of-scope (intentionally not changed)

- `screens/renter/`, `screens/host/`, `screens/shared/` — native iOS/Android counterparts.
- `App.tsx` linking config — only `navigation/RootNavigator.tsx` web stack registrations were touched.
