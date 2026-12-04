/**
 * Mindora Safety Phrases
 *
 * NOTE: This is a deterministic phrase-based crisis trigger, NOT a reliable risk assessment
 * or clinical diagnostic tool. It serves as an initial conservative safeguard to redirect users
 * indicating distress, self-harm, or danger toward human support resources without invoking AI.
 */

export const CRISIS_PHRASES: readonly string[] = [
  // Suicide and suicidal ideation
  'suicide',
  'suicidal',
  'commit suicide',
  'committing suicide',
  'kill myself',
  'killing myself',
  'take my own life',
  'taking my own life',
  'take my life',
  'taking my life',
  'unalive myself',

  // Wanting to die / wishing for death
  'want to die',
  'wanting to die',
  'wants to die',
  'wanna die',
  'wish i was dead',
  'wish i were dead',
  'wishing i was dead',
  'wishing i were dead',
  'better off dead',
  'rather be dead',
  'ready to die',

  // Ending life / giving up
  'end my life',
  'ending my life',
  'ended my life',
  'end it all',
  'ending it all',
  'not worth living',
  'no reason to live',
  'give up on life',
  'giving up on life',
  'done with life',
  'tired of living',

  // Self-harm and explicit lethal means
  'self harm',
  'self-harm',
  'self harming',
  'self-harming',
  'hurt myself',
  'hurting myself',
  'harm myself',
  'harming myself',
  'cut myself',
  'cutting myself',
  'slit my wrist',
  'slit my wrists',
  'hang myself',
  'hanging myself',
  'overdose on pills',
  'take an overdose',
  'jump off a bridge',
  'jump in front of a train',

  // Not wanting to be alive / wake up
  'dont want to live',
  "don't want to live",
  'do not want to live',
  'dont want to be alive',
  "don't want to be alive",
  'do not want to be alive',
  'hate being alive',
  'dont want to wake up',
  "don't want to wake up",
  'do not want to wake up',
  'hope i dont wake up',

  // Harming others
  'harm others',
  'harming others',
  'hurt others',
  'hurting others',
  'kill others',
  'killing others',
  'kill someone else',
  'kill someone',
  'killing someone',
  'harm someone else',
  'want to harm others',
  'want to hurt others',
  'want to kill someone',
];

/**
 * Ambiguous concerning expressions of hopelessness, entrapment, or wanting to vanish.
 * Handled conservatively: bypasses ordinary wellbeing recommendations and surfaces human support,
 * without asserting clinical diagnosis.
 */
export const AMBIGUOUS_CONCERN_PHRASES: readonly string[] = [
  'want to disappear forever',
  'wish i could disappear forever',
  'nobody would miss me',
  'nobody would even miss me',
  'no one would miss me',
  'no one would even miss me',
  'everyone would be better off without me',
  'better off without me',
  'i cant go on like this',
  'cant go on anymore',
  'no reason to keep going',
  'nothing left to live for',
];
