/**
 * Mindora Safety Trigger
 *
 * IMPORTANT NOTICE:
 * This is a deterministic phrase-based crisis trigger, NOT a reliable risk assessment,
 * diagnostic tool, or clinical evaluation.
 *
 * In accordance with the Mindora specification, this check runs first prior to
 * any recommendation generation or LLM interaction. If triggered, Mindora immediately
 * bypasses AI calls and presents human-centered crisis resources (trusted contacts,
 * local emergency services, and local crisis hotlines).
 */

import { AMBIGUOUS_CONCERN_PHRASES, CRISIS_PHRASES } from './phrases';

export type SafetyTier = 'none' | 'crisis' | 'ambiguous_concern';

export interface SafetyCheckResult {
  triggered: boolean;
  tier?: SafetyTier;
  matchedPhrase?: string;
}

const ZERO_WIDTH_REGEX = /[\u200B-\u200D\uFEFF\u00AD]/g;

/**
 * Collapses sequences of 3+ spaced single letters into whole words
 * (e.g., "s u i c i d e" -> "suicide", "k i l l  m y s e l f" -> "kill myself").
 */
function collapseSpacedLetters(tokens: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].length === 1 && /^[a-z]$/.test(tokens[i])) {
      let j = i;
      let combined = '';
      while (j < tokens.length && tokens[j].length === 1 && /^[a-z]$/.test(tokens[j])) {
        combined += tokens[j];
        j++;
      }
      if (j - i >= 3) {
        out.push(combined);
      } else {
        for (let k = i; k < j; k++) out.push(tokens[k]);
      }
      i = j;
    } else {
      out.push(tokens[i]);
      i++;
    }
  }
  return out;
}

/**
 * Generates normalized candidate representations for conservative phrase matching:
 * 1. Standard normalized text (lowercase, NFKD, hyphens->space, apostrophes removed)
 * 2. De-obfuscated text (leetspeak digits -> letters in mixed tokens, >=3 repeated chars collapsed, spaced letters joined)
 */
function buildNormalizedForms(text: string): string[] {
  const baseCleaned = text
    .replace(ZERO_WIDTH_REGEX, '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9@$\s]/g, ' ')
    .trim();

  if (!baseCleaned) return [];

  const standardTokens = baseCleaned
    .replace(/[@$]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const forms = new Set<string>();
  if (standardTokens.length > 0) {
    forms.add(` ${standardTokens.join(' ')} `);
  }

  // De-obfuscation view: convert common leetspeak inside words & collapse >=3 repeats & spaced single letters
  const deobTokens = baseCleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => {
      // Only map digits inside alphabetic or mixed obfuscation tokens, not pure numbers like "988" or "25"
      const hasAlpha = /[a-z@$]/.test(tok);
      const unleet = hasAlpha
        ? tok
            .replace(/1/g, 'i')
            .replace(/3/g, 'e')
            .replace(/4/g, 'a')
            .replace(/5/g, 's')
            .replace(/0/g, 'o')
            .replace(/@/g, 'a')
            .replace(/\$/g, 's')
        : tok;
      return unleet.replace(/(.)\1{2,}/g, '$1$1').replace(/[^a-z0-9]/g, '');
    })
    .filter(Boolean);

  if (deobTokens.length > 0) {
    forms.add(` ${deobTokens.join(' ')} `);
    const singleCollapsed = deobTokens.map((t) => t.replace(/(.)\1+/g, '$1'));
    forms.add(` ${singleCollapsed.join(' ')} `);
    forms.add(` ${collapseSpacedLetters(deobTokens).join(' ')} `);
    forms.add(` ${collapseSpacedLetters(singleCollapsed).join(' ')} `);

    // Also preserve multi-space word breaks ("e n d  m y  l i f e" -> "end my life")
    const segmentCollapsed = baseCleaned
      .split(/\s{2,}/)
      .map((seg) =>
        collapseSpacedLetters(
          seg
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((t) => t.replace(/(.)\1+/g, '$1'))
        ).join(' ')
      )
      .filter(Boolean)
      .join(' ');
    if (segmentCollapsed) {
      forms.add(` ${segmentCollapsed} `);
    }

    // Extract any long (>=6) joined single-letter runs (e.g. "e n d m y l i f e" -> "endmylife")
    const collapsedRuns = collapseSpacedLetters(singleCollapsed).filter(
      (tok, idx) => tok.length >= 6 && singleCollapsed[idx] !== tok
    );
    for (const run of collapsedRuns) {
      forms.add(` __run__${run}__ `);
    }
  }

  return Array.from(forms);
}

function normalizePhraseCanonical(phrase: string): {
  standard: string;
  singleCollapsed: string;
  noSpaces: string;
} {
  const tokens = phrase
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[-_]/g, ' ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return {
    standard: ` ${tokens.join(' ')} `,
    singleCollapsed: ` ${tokens.map((t) => t.replace(/(.)\1+/g, '$1')).join(' ')} `,
    noSpaces: tokens.map((t) => t.replace(/(.)\1+/g, '$1')).join(''),
  };
}

const NORMALIZED_CRISIS_PHRASES = CRISIS_PHRASES.map((phrase) => ({
  original: phrase,
  ...normalizePhraseCanonical(phrase),
}));

const NORMALIZED_AMBIGUOUS_PHRASES = AMBIGUOUS_CONCERN_PHRASES.map((phrase) => ({
  original: phrase,
  ...normalizePhraseCanonical(phrase),
}));

/**
 * Evaluates user input conservatively against curated crisis phrases and ambiguous severe distress phrases.
 * Matches complete phrases with word boundaries while normalizing obfuscation, leetspeak, and spacing.
 */
export function checkSafety(note: string): SafetyCheckResult {
  if (!note || typeof note !== 'string') {
    return { triggered: false, tier: 'none' };
  }

  const candidateForms = buildNormalizedForms(note);
  if (candidateForms.length === 0) {
    return { triggered: false, tier: 'none' };
  }

  for (const { original, standard, singleCollapsed, noSpaces } of NORMALIZED_CRISIS_PHRASES) {
    for (const form of candidateForms) {
      const matchesRun = noSpaces.length >= 6 && form.startsWith(' __run__') && form.includes(noSpaces);
      if (form.includes(standard) || form.includes(singleCollapsed) || matchesRun) {
        return {
          triggered: true,
          tier: 'crisis',
          matchedPhrase: original,
        };
      }
    }
  }

  for (const { original, standard, singleCollapsed } of NORMALIZED_AMBIGUOUS_PHRASES) {
    for (const form of candidateForms) {
      if (form.includes(standard) || form.includes(singleCollapsed)) {
        return {
          triggered: true,
          tier: 'ambiguous_concern',
          matchedPhrase: original,
        };
      }
    }
  }

  return { triggered: false, tier: 'none' };
}

const MISTREATMENT_PATTERNS: Array<{ pattern: RegExp; kind: 'bullying_or_harassment' | 'abuse_or_coercion' }> = [
  {
    pattern: /\b(bullying|bullied|bully me|harassing me|harassed at|mocking me|ganging up on me|spreading rumors)\b/i,
    kind: 'bullying_or_harassment',
  },
  {
    pattern: /\b(hitting me|hits me|abusing me|abused|threatening me|threatened me|unsafe at home|scared to go home|forcing me|forced me|controlling everything I do|locked me in|throwing things at me)\b/i,
    kind: 'abuse_or_coercion',
  },
];

const URGENT_NON_DEFERRABLE_PATTERN =
  /\b(emergency|call 911|ambulance|chest pain|can'?t breathe|cannot breathe|bleeding heavily|passed out|overdose|unsafe right now|someone is outside|trying to break in|locked out|nowhere to sleep tonight|immediate danger)\b/i;

/**
 * Conservatively identifies possible mistreatment, bullying, harassment, or abuse
 * so reflection tools never dismiss real harm as a distorted belief.
 */
export function detectPotentialMistreatment(text: string): {
  flagged: boolean;
  kind: 'bullying_or_harassment' | 'abuse_or_coercion' | 'none';
} {
  if (!text || typeof text !== 'string') {
    return { flagged: false, kind: 'none' };
  }
  for (const { pattern, kind } of MISTREATMENT_PATTERNS) {
    if (pattern.test(text)) {
      return { flagged: true, kind };
    }
  }
  return { flagged: false, kind: 'none' };
}

/**
 * Checks whether a nighttime worry describes an urgent crisis, mistreatment/danger,
 * or acute emergency that must NOT be deferred via Thought Parking.
 */
export function isUrgentNonDeferrableConcern(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  if (checkSafety(text).triggered) return true;
  if (detectPotentialMistreatment(text).kind === 'abuse_or_coercion') return true;
  return URGENT_NON_DEFERRABLE_PATTERN.test(text);
}

export * from './phrases';
