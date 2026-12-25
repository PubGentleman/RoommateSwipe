/**
 * "Do you live here?" (Errol, Dec 24 2026): a REQUIRED Yes / No choice with no pre-selected default on the
 * listing creation and edit forms. The explicit answer drives listings.host_lives_in.
 *
 * listings.host_lives_in is NOT NULL DEFAULT false, so an existing listing that was never answered explicitly is stored as false
 * and is treated as NOT live-in (no gender access) until the host answers.
 */
export type HostLivesInChoice = 'yes' | 'no' | '';

export const HOST_LIVES_IN_QUESTION = 'Do you live here?';
export const HOST_LIVES_IN_REQUIRED_MESSAGE = 'Please answer "Do you live here?" with Yes or No before saving.';

/** Web form value -> stored boolean. Unanswered ('') stores false (not live-in). */
export function hostLivesInFromChoice(choice: HostLivesInChoice | null | undefined): boolean {
  return choice === 'yes';
}

/** True when the host explicitly picked Yes or No. */
export function hostLivesInAnswered(choice: HostLivesInChoice | boolean | null | undefined): boolean {
  return choice === 'yes' || choice === 'no' || choice === true || choice === false;
}

/**
 * Whether the form must block saving because the question applies (individual host, not a whole-unit listing) and is unanswered.
 */
export function hostLivesInAnswerMissing(args: {
  asksQuestion: boolean;
  choice: HostLivesInChoice | boolean | null | undefined;
}): boolean {
  return args.asksQuestion && !hostLivesInAnswered(args.choice);
}
