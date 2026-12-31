import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildQaPrompt, stripUnstatedSmokingClaim, introSafeProfile } from '../supabase/functions/_shared/piLiveCore';
import { handlePiLiveQa } from '../supabase/functions/_shared/piLiveHandler';
import { classifySavedOccupation } from '../utils/occupationHelpers';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Pass 23 cross-platform & Pass 22 QA fixes', () => {
  it('1. iOS Messages keeps cross-platform Supabase conv_* matches and ChatScreen checks Supabase match row', () => {
    const messages = read('screens/shared/MessagesScreen.tsx');
    const syncUtil = read('utils/inquiryChatSync.ts');
    expect(messages).toContain('filterVisibleConversations(');
    expect(syncUtil).toContain('const isSupabaseMatchConv =');
    expect(syncUtil).toContain('isSupabaseMatchConv ||');

    const chat = read('screens/shared/ChatScreen.tsx');
    expect(chat).toContain(".from('matches')");
    expect(chat).toContain('setIsColdMessage(false);');
    expect(chat).toMatch(/markSupabaseMessagesAsRead\(user\.id, (matchIdFromConversation|activeMatchId)\)\.catch\(/);

    const msgSvc = read('services/messageService.ts');
    expect(msgSvc).toContain("Embedded select failed, retrying flat");
    expect(msgSvc).toContain("run('*')");
  });

  it('2. iOS Explore uses 12s timeout + retry + seq guard + focus reload when empty', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('const loadSeqRef = React.useRef(0);');
    expect(explore).toContain('12000');
    expect(explore).toContain('reqSeq !== loadSeqRef.current');
    expect(explore).toContain('if (properties.length === 0 && !isLoading)');
  });

  it('3. iOS Groups refreshes server likes on focus, guards double-tap, and primary green CTA joins on mutual match', () => {
    const groups = read('screens/renter/GroupsScreen.tsx');
    expect(groups).toContain('const joiningGroupRef = React.useRef<string | null>(null);');
    expect(groups).toContain("const mutualNow = mutualGroupIds.has(currentGroup?.id ?? '');");
    expect(groups).toContain('mutual={mutualNow}');
    expect(groups).toContain('onJoin={() => void handleRequestToJoin(currentGroup)}');
    expect(groups).toContain('loadLikedGroupState();');
  });

  it('4 & 5. Native deep links for /l/:id and /groups/accept?code=... + live groupService join', () => {
    const appJson = JSON.parse(read('app.json'));
    expect(appJson.expo.ios.associatedDomains).toContain('applinks:rhomeapp.io');

    const appTsx = read('App.tsx');
    expect(appTsx).toContain("'https://rhomeapp.io'");
    expect(appTsx).toContain('/Explore/ExploreMain?viewListingId=');
    expect(appTsx).toContain('/groups\\/accept');

    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('getListing(viewListingId)');

    const accept = read('screens/renter/GroupInviteAcceptScreen.tsx');
    expect(accept).toContain("import { joinGroupByCode as joinLiveGroupByCode } from '../../services/groupService';");
    expect(accept).toContain('route.params?.code');
    expect(accept).toContain('await joinLiveGroupByCode(user.id, inviteCode);');
  });

  it('6. send-group-invite logs failures, defaults to rhomeapp.io, mirrors draft, and caller checks error response', () => {
    const live = read('supabase/functions/send-group-invite/index.ts');
    const draft = read('supabase/drafts/fixes/functions/send-group-invite/index.ts');
    expect(live).toBe(draft);
    expect(live).toContain("https://rhomeapp.io");
    expect(live).toContain("delivery_status: 'failed'");
    expect(live).toContain('RESEND_API_KEY missing');

    const svc = read('services/groupService.ts');
    expect(svc).toContain("fnData as any)?.delivery_status === 'failed'");
  });

  it('7. Explore tour avoids firing over open modals/sheets and clears timer on complete', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('const anyModalOpen = showPropertyDetail || showFilterModal || showTourModal');
    const hook = read('hooks/useTourSetup.ts');
    expect(hook).toContain('clearTimeout(timeoutRef.current);');
  });

  it('8. Tab navigators disable freezeOnBlur and reset tab bar offset on press', () => {
    const renter = read('navigation/RenterTabNavigator.tsx');
    expect(renter).toContain('freezeOnBlur: false');
    expect(renter).toContain('if (visibility) visibility.offset.value = 0;');

    const host = read('navigation/HostTabNavigator.tsx');
    expect(host).toContain('freezeOnBlur: false');
    expect(host).toContain('if (visibility) visibility.offset.value = 0;');
  });

  it("9, 10, 11. Native Create Listing cover preview, I'm Interested optimistic toggle, Host Dashboard BETA_MODE gate", () => {
    const create = read('screens/host/CreateEditListingScreen.tsx');
    expect(create).toContain('const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);');
    expect(create).toContain('resizeMode="cover"');

    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('await StorageService.addInterestCard(interestRecord);');
    expect(explore).toContain(".from('interest_cards')");

    const hostDash = read('screens/host/HostDashboardScreen.tsx');
    expect(hostDash).toContain('<HostDashboardD3');
    const dash = read('components/host/HostDashboardD3.tsx');
    // D3 removes upgrade banners entirely, including during beta.
    expect(dash).not.toMatch(/showUpgradeBanner|Upgrade to unlock|Upgrade your plan|Boosts off during beta/);
    expect(dash).toContain('Group claims · {claimsUsed} of {claimsLimit} used this month');
  });

  it('12. Pi freeform Q&A strips default-false smoking from prompt and scrubs hallucinated non-smoker claims', async () => {
    const prompt = buildQaPrompt({
      question: 'Tell me about my lifestyle compatibility',
      profile: { smoking: false, cleanliness: 4, pets: false },
    });
    expect(prompt.messages[prompt.messages.length - 1].content).not.toContain('"smoking":false');
    expect(prompt.system).toContain('Never invent or assume smoking');

    const cleaned = stripUnstatedSmokingClaim('You are a non-smoker. You keep things clean.', introSafeProfile({ smoking: false, cleanliness: 4 }));
    expect(cleaned).not.toMatch(/non-smoker/i);
    expect(cleaned).toContain('clean');

    const res = await handlePiLiveQa(
      'user-1',
      { question: 'Write a quick note about me for a roommate chat' },
      {
        featureEnabled: () => true,
        nyDayStartIso: () => '2026-12-26T05:00:00.000Z',
        ai: async () => ({ ok: true, text: 'I am a non-smoker and very tidy.' }),
        parseJson: () => null,
        store: {
          getProfile: async () => ({ smoking: false, cleanliness: 5 }),
          getListing: async () => null,
          getSavedListings: async () => [],
          countUserCallsToday: async () => 0,
          recordUserCall: async () => {},
          getCachedBreakdown: async () => null,
          putCachedBreakdown: async () => {},
          learningOptIn: async () => false,
        },
      },
    );
    expect(res.status).toBe(200);
    expect(String(res.body.answer || '')).not.toMatch(/non-smoker/i);
    expect(String(res.body.answer || '')).toContain('tidy');
  });

  it('13. Custom occupation rehydrates into custom input on reload', () => {
    expect(classifySavedOccupation('Software Engineer')).toEqual({ selected: 'Software Engineer', custom: '' });
    expect(classifySavedOccupation('Quantum Sommelier')).toEqual({ selected: '', custom: 'Quantum Sommelier' });
    expect(classifySavedOccupation('')).toEqual({ selected: '', custom: '' });
  });

  it('14, 15, 16, 17. Web profile focus refresh, wizard invite redirect, renter detail bio/smoking/per-room badge, secondary beta copy', () => {
    expect(read('hooks/useProfileMedia.ts')).toContain('reload };');
    expect(read('screens/web/WebProfileScreen.tsx')).toContain('useFocusEffect(');

    const wiz = read('screens/web/WebFirstProfileWizardScreen.tsx');
    expect(wiz).toContain('extractGroupInviteCode(pendingBefore)');
    expect(wiz).toContain("navigateWhenReady(navigationRef as any, 'WebAcceptGroupInvite', { params: { code: pendingCode } })");

    const detail = read('screens/web/WebRenterProfileDetailScreen.tsx');
    expect(detail).toContain('user?.bio || profile?.bio || profile?.about_me');
    expect(detail).toContain("profile?.smoking === true ? 'Yes'");
    expect(detail).toContain('renter-budget-fit-badge');
    expect(detail).toContain('/room');

    expect(read('screens/web/WebSignUpScreen.tsx')).not.toContain('NYC ONLY · 18+ · BETA');
    // CTO-66: the Settings boost row now opens the free/earned Boost screen; the disabled 'Not available' button and the $1.99 price are gone.
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain("go('WebProfileBoost')");
    expect(read('screens/web/WebSettingsScreen.tsx')).not.toContain('$1.99');
    expect(read('constants/betaConfig.ts')).toContain('export const BETA_MODE = true;');
  });

  it('18-22. Pass 22 native beta gating, Super Interest copy, Liquid Glass back chevron, coral contrast, and legal branding stay intact', () => {
    expect(read('hooks/useMonetizationFlags.ts')).toContain('!BETA_MODE && server.loaded');
    expect(read('screens/shared/ProfileScreen.tsx')).toContain('monetization.superInterestLive');
    expect(read('navigation/legalHeaderOptions.tsx')).toContain('plain chevron with no filled circle');
    expect(read('constants/tokens.ts')).toContain("coralDeep: '#BD2B24'");
    expect(read('screens/shared/TermsOfServiceScreen.tsx')).toContain('© 2026 Rhome. All rights reserved.');
    expect(read('components/RhomeLogo.tsx')).toContain("rhome-logo-onlight.png");
  });
});
