import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { roomLabelToProfileRoomType, profileRoomTypeToLabel } from '../utils/onboardingRoomType';
import { wizardDraftKey, serializeWizardDraft, parseWizardDraft, WIZARD_DRAFT_TTL_MS } from '../utils/wizardDraft';
import { moveInStepDone, moveInDateProblem, moveInDateToSave } from '../utils/onboardingMoveIn';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('onboard-fix-1215 room type', () => {
  const ROOMS = ['Private room', 'Shared room', 'Either'];
  const PLACE = ['Private room', 'Shared room', 'Studio', 'Whole apartment', 'Either'];
  it('maps every wizard label to a profiles.room_type value and back', () => {
    for (const l of PLACE) expect(profileRoomTypeToLabel(roomLabelToProfileRoomType(l), PLACE)).toBe(l);
    for (const l of ROOMS) expect(profileRoomTypeToLabel(roomLabelToProfileRoomType(l), ROOMS)).toBe(l);
  });
  it('reads older phone-wizard values', () => {
    expect(profileRoomTypeToLabel('private_room', ROOMS)).toBe('Private room');
    expect(profileRoomTypeToLabel('private,shared', ROOMS)).toBe('Either');
    expect(profileRoomTypeToLabel('apartment', ROOMS)).toBeNull();
    expect(profileRoomTypeToLabel('', ROOMS)).toBeNull();
  });
  it('web wizards no longer write users.room_preference', () => {
    for (const f of ['screens/web/WebRoommateOnboardingScreen.tsx', 'screens/web/WebPlaceSeekerOnboardingScreen.tsx']) {
      const s = read(f);
      expect(s).not.toMatch(/room_preference:/);
      expect(s).toMatch(/room_type: roomType|room_type: roomLabelToProfileRoomType/);
    }
  });
});

describe('onboard-fix-1215 wizard drafts', () => {
  const now = Date.now();
  it('keys are per wizard and per user', () => {
    expect(wizardDraftKey('roommate-prefs', 'u1')).not.toBe(wizardDraftKey('roommate-prefs', 'u2'));
    expect(wizardDraftKey('roommate-prefs', 'u1')).not.toBe(wizardDraftKey('place-prefs', 'u1'));
  });
  it('round-trips and rejects other versions, junk and expired drafts', () => {
    const raw = serializeWizardDraft(3, { a: 1 }, 1, now);
    expect(parseWizardDraft(raw, { version: 1, maxStep: 5, now })).toEqual({ step: 3, data: { a: 1 }, savedAt: now });
    expect(parseWizardDraft(raw, { version: 2, maxStep: 5, now })).toBeNull();
    expect(parseWizardDraft('{bad', { version: 1, maxStep: 5, now })).toBeNull();
    expect(parseWizardDraft(raw, { version: 1, maxStep: 5, now: now + WIZARD_DRAFT_TTL_MS + 1 })).toBeNull();
    expect(parseWizardDraft(serializeWizardDraft(99, { a: 1 }, 1, now), { version: 1, maxStep: 5, now })?.step).toBe(5);
  });
  it('both web preference wizards restore and clear drafts', () => {
    for (const f of ['screens/web/WebRoommateOnboardingScreen.tsx', 'screens/web/WebPlaceSeekerOnboardingScreen.tsx']) {
      const s = read(f);
      expect(s).toMatch(/useWizardDraft</);
      expect(s).toMatch(/await draft\.clear\(\)/);
    }
  });
});

describe('onboard-fix-1215 move-in date step', () => {
  const today = new Date(2026, 11, 22);
  it('flag off: done once a move-in date is on file', () => {
    expect(moveInStepDone({ move_in_date: '2027-01-15' }, false)).toBe(true);
    expect(moveInStepDone({ move_in_date: null }, false)).toBe(false);
    expect(moveInStepDone({}, false)).toBe(false);
  });
  it('flag on: keeps the matching-gaps rule (date and budget)', () => {
    expect(moveInStepDone({ move_in_date: '2027-01-15' }, true)).toBe(false);
    expect(moveInStepDone({ move_in_date: '2027-01-15', budget_max: 2000 }, true)).toBe(true);
  });
  it('validates the date and writes only move_in_date', () => {
    expect(moveInDateProblem('', { now: today })).toBe('Add your move-in date');
    expect(moveInDateProblem('2027-01-15', { now: today })).toBeNull();
    expect(moveInDateProblem('2026-01-15', { now: today })).toBe('Pick a move-in date from today on');
    expect(moveInDateProblem('2026-01-15', { now: today, savedMoveIn: '2026-01-15' })).toBeNull();
    expect(moveInDateToSave('2027-01-15')).toEqual({ move_in_date: '2027-01-15' });
  });
  it('first-time onboarding shows the step even while MATCHING_GAPS_ENABLED is off', () => {
    const web = read('screens/web/WebPlaceSeekerOnboardingScreen.tsx');
    expect(web).not.toMatch(/useState\(!MATCHING_GAPS_ENABLED\)/);
    expect(web).toMatch(/moveInDateProblem\(moveInDate, \{ savedMoveIn \}\)/);
    const native = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect(native).not.toMatch(/MATCHING_GAPS_ENABLED \? \(\['moveBasics'\]/);
    expect(native).toMatch(/dateOnly=\{!MATCHING_GAPS_ENABLED\}/);
  });
});
