/** Designer fixes (M1–M5, quick wins, R1–R10): token contrast, render checks and source checks. */
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { contrastRatio } from '../utils/contrast';
import { palette, tokens, badgeColors, MIN_TAP, MIN_TEXT, hitSlopFor, readableOn, isTranslucent, opaque, DARK_MUTED_TEXT } from '../constants/tokens';
import { ReportBlockSheet } from '../components/ReportBlockSheet';
import { USER_REPORT_REASONS, getLabelsForType } from '../constants/reportBlock';
import { listingCardActions } from '../utils/listingActions';
import { ProgressBar } from '../components/questionnaire/ProgressBar';
import { a11yState } from '../utils/a11y';
import { notify, subscribeToasts } from '../screens/web/_actions';

const src = (p: string) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url).href), 'utf8');

describe('M1 contrast tokens', () => {
  const pairs: Array<[string, string, string]> = [
    ['onPrimary on primary', tokens.onPrimary, tokens.primary],
    ['onPrimaryStrong on primaryStrong', tokens.onPrimaryStrong, tokens.primaryStrong],
    ['primaryText on white', tokens.primaryText, palette.white],
    ['onHostAccent on hostAccent', tokens.onHostAccent, tokens.hostAccent],
    ['hostAccentText on white', tokens.hostAccentText, palette.white],
    ['onSuccess on success', tokens.onSuccess, tokens.success],
    ['successText on white', tokens.successText, palette.white],
    ['errorText on white', tokens.errorText, palette.white],
    ['infoText on white', tokens.infoText, palette.white],
    ['textMuted on white', tokens.textMuted, palette.white],
    ['textMutedOnDark on #141414', tokens.textMutedOnDark, palette.darkBg],
    ['DARK_MUTED_TEXT on #181818', DARK_MUTED_TEXT, '#181818'],
    ['white on #A3241D (Continue / Pi gradient end)', palette.white, '#A3241D'],
  ];
  for (const [n, fg, bg] of pairs) it(`${n} ≥ 4.5`, () => expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5));
  for (const [k, v] of Object.entries(badgeColors)) it(`badge ${k} ≥ 4.5`, () => expect(contrastRatio(v.fg, v.bg)).toBeGreaterThanOrEqual(4.5));
  it('readableOn picks amber on dark and dark amber on light', () => {
    expect(readableOn('#141414', [palette.amber, palette.amberText])).toBe(palette.amber);
    expect(readableOn('#FFFFFF', [palette.amber, palette.amberText])).toBe(palette.amberText);
  });
  it('the old failing pairs really failed (guards the measurement)', () => {
    expect(contrastRatio('#FFFFFF', '#FF6B6B')).toBeLessThan(3);
    expect(contrastRatio('#555555', '#141414')).toBeLessThan(3);
  });
});

describe('quick wins: tap targets and text floor', () => {
  it('44pt minimum and 14px floor', () => { expect(MIN_TAP).toBe(44); expect(MIN_TEXT).toBe(14); });
  it('hitSlopFor brings small visuals to 44', () => {
    for (const s of [22, 32, 36, 38]) { const h = hitSlopFor(s); expect(s + h.top + h.bottom).toBeGreaterThanOrEqual(44); }
  });
  for (const f of ['screens/web/WebRoommatesScreen.tsx', 'screens/host/BrowseRentersScreen.tsx', 'screens/host/CreateEditListingScreen.tsx', 'components/ReportBlockSheet.tsx', 'components/AIFloatingButton.tsx', 'components/questionnaire/ProgressBar.tsx']) {
    it(`${f}: no fontSize below 14`, () => {
      const small = [...src(f).matchAll(/fontSize:\s*(\d+)/g)].map((m) => +m[1]).filter((n) => n < 14);
      // BrowseRenters keeps one 11px count badge inside an 18px circle (filter count).
      expect(small.filter((n) => !(f.includes('BrowseRenters') && n === 11))).toEqual([]);
    });
  }
});

describe('M2 accessibility', () => {
  it('a11yState mirrors to aria-* (react-native-web ignores accessibilityState)', () => {
    expect(a11yState({ checked: true, expanded: false })).toMatchObject({ 'aria-checked': true, 'aria-expanded': false });
  });
  const minLabels: Record<string, number> = {
    'screens/renter/onboarding/RoommateOnboardingScreen.tsx': 10,
    'screens/host/BrowseRentersScreen.tsx': 9,
    'screens/host/CreateEditListingScreen.tsx': 20,
    'screens/host/MyListingsScreen.tsx': 3,
    'components/ReportBlockModal.tsx': 3,
    'components/AppHeader.tsx': 4,
  };
  for (const [f, n] of Object.entries(minLabels)) it(`${f}: ≥${n} accessibilityLabel/Role`, () => {
    expect((src(f).match(/accessibility(Label|Role)=/g) || []).length).toBeGreaterThanOrEqual(n);
  });
  it('onboarding respects Reduce Motion', () => {
    const s = src('screens/renter/onboarding/RoommateOnboardingScreen.tsx');
    expect(s).toContain('useReducedMotion()');
    expect(s).toMatch(/entering=\{reduceMotion \? undefined : FadeInDown/);
  });
  it('roommate stepper is adjustable and announces its value', () => {
    const s = src('screens/renter/onboarding/RoommateOnboardingScreen.tsx');
    expect(s).toContain('accessibilityRole="adjustable"');
    expect(s).toContain('accessibilityLabel="Fewer roommates"');
    expect(s).toContain('accessibilityLabel="More roommates"');
  });
});

describe('M3 Browse Renters retry', () => {
  const s = src('screens/host/BrowseRentersScreen.tsx');
  it('no "Pull down to retry" alert; has Retry button and RefreshControl', () => {
    expect(s).not.toContain('Pull down to retry');
    expect(s).toContain('testID="browse-renters-retry"');
    expect(s).toMatch(/refreshControl=\{<RefreshControl/);
  });
});

describe('M4 web roommate card', () => {
  const s = src('screens/web/WebRoommatesScreen.tsx');
  it('no fake Ask AI pill, no Save label on the like action', () => {
    expect(s).not.toContain('Ask AI');
    expect(s).not.toMatch(/>Save</);
  });
  it('has Pass (sendPass), Why? panel, Like, More', () => {
    const deck = src('components/RoommateSwipeDeck.tsx');
    const shared = src('components/deck/SharedDeckCard.tsx');
    for (const id of ['pass', 'undo', 'super', 'like']) expect(shared).toContain("testIDPrefix + '-" + id + "-btn'");
    expect(deck).toContain('<DeckActionRow');
    expect(s).toContain("testID={`why-panel-${piCard?.id ?? 'none'}`}");
    expect(s).toContain('menuItems={renterMenu.menuItems}');
    expect(s).toContain('sendPass(user.id, c.id, c.match, undefined, undefined, c.matchKnown ? c.match : null)');
  });
  it('actions are siblings of the profile button, not nested in it', () => {
    const shared = src('components/deck/SharedDeckCard.tsx');
    const shell = shared.slice(shared.indexOf('export function DeckCardShell('), shared.indexOf('export function DeckPhotoArrow('));
    const open = shell.indexOf('<Pressable\n');
    const close = shell.indexOf('</Pressable>', open);
    expect(open).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(open);
    expect(shell.slice(open + 1, close)).not.toContain('<Pressable');
    expect(shell.indexOf('{photoOverlay')).toBeGreaterThan(close);
    expect(shell.indexOf('{bookmark ?')).toBeGreaterThan(close);
    const deck = src('components/RoommateSwipeDeck.tsx');
    expect(deck.indexOf('<DeckActionRow')).toBeGreaterThan(deck.indexOf('{renderCard(active)}'));
  });
  it('no window.confirm for report; uses the shared sheet', () => {
    expect(s).not.toContain('confirmAction(');
    expect(s).toContain('<ReportBlockSheet');
  });
});

describe('M5 one report + block pattern', () => {
  it('native modal and web sheet share reasons/copy', () => {
    expect(src('components/ReportBlockModal.tsx')).toContain("from '../constants/reportBlock'");
    expect(src('components/ReportBlockSheet.tsx')).toContain("from '../constants/reportBlock'");
  });
  it('sheet menu offers report and block', () => {
    const html = renderToStaticMarkup(<ReportBlockSheet visible userName="Sam" onClose={() => {}} onReport={() => {}} onBlock={() => {}} />);
    expect(html).toContain('data-testid="report-open"');
    expect(html).toContain('data-testid="block-open"');
    expect(html).toContain(getLabelsForType('user', 'Sam').blockLabel);
  });
  it('report step lists every reason as a radio with submit disabled until one is picked', () => {
    const html = renderToStaticMarkup(<ReportBlockSheet visible initialStep="report" userName="Sam" onClose={() => {}} onReport={() => {}} />);
    for (const r of USER_REPORT_REASONS) expect(html).toContain(`data-testid="report-reason-${r.id}"`);
    expect((html.match(/role="radio"/g) || []).length).toBe(USER_REPORT_REASONS.length);
    expect(html).toMatch(/aria-disabled="true"[^>]*data-testid="report-submit"|data-testid="report-submit"[^>]*aria-disabled="true"/);
  });
  it('block asks inside the sheet, not window.confirm', () => {
    const html = renderToStaticMarkup(<ReportBlockSheet visible initialStep="confirmBlock" userName="Sam" onClose={() => {}} onReport={() => {}} onBlock={() => {}} />);
    expect(html).toContain('data-testid="block-confirm"');
    expect(src('components/ReportBlockSheet.tsx')).not.toMatch(/window\.(confirm|alert)/);
  });
});

describe('toast instead of browser alert (web)', () => {
  it('notify() goes to a mounted toast host', () => {
    const got: string[] = [];
    const off = subscribeToasts((t) => got.push(t.message));
    notify('Saved');
    off();
    expect(got).toEqual(['Saved']);
  });
});

describe('R1/R9 no see-through surfaces', () => {
  it('isTranslucent / opaque', () => {
    expect(isTranslucent('rgba(26,26,26,0.85)')).toBe(true);
    expect(isTranslucent('#1A1A1A')).toBe(false);
    expect(isTranslucent('#1A1A1ACC')).toBe(true);
    expect(opaque('rgba(0,0,0,0.5)', '#1E1E1E')).toBe('#1E1E1E');
  });
  it('alert card and header use opaque()', () => {
    expect(src('components/modals/AppConfirmModal.tsx')).toMatch(/backgroundColor: opaque\(theme\.card/);
    expect(src('components/AppHeader.tsx')).toMatch(/backgroundColor: opaque\(theme\.headerBackground/);
  });
  it('alert confirm button text passes on every variant fill', () => {
    const s = src('components/modals/AppConfirmModal.tsx');
    expect(s).toContain('fill: palette.red, onFill: palette.white');
    expect(contrastRatio(palette.white, palette.red)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.ink, palette.amber)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.ink, palette.coral)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.ink, palette.green)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('R3 host listing card: one primary, Edit, More', () => {
  it('active listing', () => {
    const a = listingCardActions('active', { canBoost: true, hasExistingRoommates: false });
    expect(a.primary.id).toBe('pis_picks');
    expect(a.edit?.id).toBe('edit');
    expect(a.menu.map((m) => m.id)).toEqual(['boost', 'pause', 'mark_rented', 'archive']);
  });
  it('paused / rented / archived', () => {
    expect(listingCardActions('paused', { canBoost: true, hasExistingRoommates: true }).menu.map((m) => m.id)).toEqual(['roommates', 'archive']);
    expect(listingCardActions('rented', { canBoost: false, hasExistingRoommates: false }).menu.map((m) => m.id)).toEqual(['group_outreach', 'archive']);
    const ar = listingCardActions('archived', { canBoost: true, hasExistingRoommates: true });
    expect(ar.primary.id).toBe('restore'); expect(ar.edit).toBeNull(); expect(ar.menu.map((m) => m.id)).toEqual(['delete']);
  });
  it('at most 3 visible buttons on a card (was 6)', () => {
    for (const st of ['active', 'paused', 'rented', 'archived'] as const) {
      const a = listingCardActions(st, { canBoost: true, hasExistingRoommates: true });
      expect(1 + (a.edit ? 1 : 0) + (a.menu.length ? 1 : 0)).toBeLessThanOrEqual(3);
    }
  });
});

describe('R5 single-step progress', () => {
  it('ProgressBar renders nothing for 1 step and a labelled progressbar otherwise', () => {
    expect(renderToStaticMarkup(<ProgressBar currentStep={0} totalSteps={1} />)).toBe('');
    const html = renderToStaticMarkup(<ProgressBar currentStep={1} totalSteps={4} />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('Step 2 of 4');
  });
});

describe('R10 assistant name', () => {
  it('assistant button is labelled Pi', () => {
    const s = src('components/AIFloatingButton.tsx');
    expect(s).toContain('>Pi<');
    expect(s).toContain('accessibilityLabel="Pi, your assistant"');
  });
});
