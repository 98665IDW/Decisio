// Relevance ranking and contradiction heuristics for Decisio.
// Pure functions, no Forge imports — unit-tested with plain Node.
//
// The contradiction check is deliberately transparent: it never claims
// certainty. It combines (a) topic overlap between the proposal and a
// past decision, and (b) stance signals — curated antonym dimensions
// (adopt vs reject, allow vs block, build vs buy, ...) plus negated
// shared terms. Every flag it raises comes with human-readable reasons
// so a person can judge for themselves.

import { contentWordMap, contentWords, stem, tokenize, STOPWORDS } from './text.js';

function overlapCoefficient(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let shared = 0;
  for (const w of setA) if (setB.has(w)) shared += 1;
  return shared / Math.min(setA.size, setB.size);
}

/**
 * How relevant a candidate decision is to a topic, 0..1.
 * The title counts extra: a decision whose title is about the topic is
 * a stronger hit than one that merely mentions it in passing.
 */
export function relevanceScore(topic, candidateTitle, candidateBody = '') {
  const topicWords = contentWords(topic);
  if (!topicWords.size) return 0;
  const titleOverlap = overlapCoefficient(topicWords, contentWords(candidateTitle));
  const bodyOverlap = overlapCoefficient(
    topicWords,
    contentWords(`${candidateTitle} ${candidateBody}`),
  );
  return 0.65 * titleOverlap + 0.35 * bodyOverlap;
}

// --- Stance detection -----------------------------------------------------

const DIMENSIONS = [
  {
    name: 'adoption',
    aLabel: 'in favour',
    bLabel: 'against',
    a: /\b(adopt|adopting|implement|implementing|introduce|introducing|roll(?:ing)? out|switch(?:ing)?(?:\s+\w+){0,3}?\s+to|migrat(?:e|ing|ion)(?:\s+\w+){0,3}?\s+to|move to|moving to|standardi[sz](?:e|ing) on|go with|going with|choose|chose|chosen|select(?:ed|ing)?|pick(?:ed)?|approve|approving|approved)\b/,
    b: /\b(reject|rejecting|rejected|avoid|avoiding|drop|dropping|dropped|abandon|abandoning|deprecat\w+|phase out|phasing out|discontinu\w+|not use|never use|ruled out|rule out|against)\b/,
  },
  {
    name: 'access',
    aLabel: 'open / allowed',
    bLabel: 'restricted / blocked',
    a: /\b(allow|allowing|allowed|permit|permitting|permitted|enable|enabling|enabled|open(?:ing)? up|public(?:ly)? available|self-serve|self-service)\b/,
    b: /\b(block|blocking|blocked|forbid|forbidding|disable|disabling|disabled|restrict|restricting|restricted|prohibit\w*|internal only|private only|invite only|whitelist only)\b/,
  },
  {
    name: 'sourcing',
    aLabel: 'build in-house',
    bLabel: 'buy / outsource',
    a: /\b(build|building|built) (?:it |this |our|in-house)|in-house|self-host\w*|internally developed|custom-built\b/,
    b: /\b(buy|buying|outsource|outsourc\w+|third-party|third party|vendor|saas|off-the-shelf|managed service)\b/,
  },
  {
    name: 'requirement',
    aLabel: 'required',
    bLabel: 'optional',
    a: /\b(require|requiring|required|mandatory|must|enforce|enforcing|enforced|compulsory)\b/,
    b: /\b(optional|voluntary|not required|no longer required|remove the requirement|drop the requirement|recommended only)\b/,
  },
  {
    name: 'direction',
    aLabel: 'increase / expand',
    bLabel: 'decrease / reduce',
    a: /\b(increase|increasing|increased|raise|raising|raised|expand|expanding|extend|extending|lengthen|more)\b/,
    b: /\b(decrease|decreasing|decreased|reduce|reducing|reduced|lower|lowering|shrink|shorten|shortening|less|fewer|cut|cutting)\b/,
  },
];

/** Extract the stance a text takes on each dimension it mentions. */
export function extractStances(text) {
  const lower = (text || '').toLowerCase();
  const stances = new Map();
  for (const dim of DIMENSIONS) {
    const aMatch = lower.match(dim.a);
    const bMatch = lower.match(dim.b);
    if (aMatch && bMatch) {
      // Both sides mentioned — trust whichever appears first (texts
      // usually state their own position before rebutting the other).
      stances.set(dim.name, {
        side: aMatch.index < bMatch.index ? 'a' : 'b',
        phrase: (aMatch.index < bMatch.index ? aMatch : bMatch)[0],
      });
    } else if (aMatch) {
      stances.set(dim.name, { side: 'a', phrase: aMatch[0] });
    } else if (bMatch) {
      stances.set(dim.name, { side: 'b', phrase: bMatch[0] });
    }
  }
  return stances;
}

const NEGATORS = new Set([
  'not', 'no', 'never', 'without', 'cannot', "can't", 'cant', "won't",
  'wont', "don't", 'dont', "doesn't", 'doesnt', "isn't", 'isnt',
  "aren't", "shouldn't", 'nor', 'neither',
]);

/** Stems of content words that appear shortly after a negator. */
export function negatedTerms(text) {
  const tokens = tokenize(text);
  const negated = new Set();
  tokens.forEach((token, i) => {
    if (!NEGATORS.has(token)) return;
    for (let j = i + 1; j <= Math.min(i + 3, tokens.length - 1); j += 1) {
      const bare = tokens[j].replace(/^'+|'+$/g, '');
      if (bare.length >= 3 && !STOPWORDS.has(bare)) negated.add(stem(bare));
    }
  });
  return negated;
}

// --- Contradiction analysis ------------------------------------------------

/**
 * Compare a proposed decision against one recorded past decision.
 * Returns a 0..100 score, a verdict, and the reasons behind both.
 *
 * verdicts:
 *  - 'potential-contradiction' — strong topic overlap AND opposing stance
 *  - 'related'                 — same topic, no opposing stance found
 *  - 'weakly-related'          — some shared terms only
 *  - 'unrelated'               — no meaningful overlap
 */
export function analyzeContradiction(proposalText, decisionText) {
  const proposalMap = contentWordMap(proposalText);
  const decisionMap = contentWordMap(decisionText);
  const proposalWords = new Set(proposalMap.keys());
  const decisionWords = new Set(decisionMap.keys());

  const sharedStems = [...proposalWords].filter((w) => decisionWords.has(w));
  const sharedTerms = sharedStems.map((s) => decisionMap.get(s) || proposalMap.get(s));
  const overlap = sharedStems.length
    ? sharedStems.length / Math.min(proposalWords.size || 1, decisionWords.size || 1)
    : 0;

  const proposalStances = extractStances(proposalText);
  const decisionStances = extractStances(decisionText);
  const agree = [];
  const conflict = [];
  for (const [dimName, p] of proposalStances) {
    const d = decisionStances.get(dimName);
    if (!d) continue;
    const dim = DIMENSIONS.find((x) => x.name === dimName);
    const entry = {
      dimension: dimName,
      proposalSays: p.phrase,
      decisionSays: d.phrase,
      proposalStance: p.side === 'a' ? dim.aLabel : dim.bLabel,
      decisionStance: d.side === 'a' ? dim.aLabel : dim.bLabel,
    };
    if (p.side === d.side) agree.push(entry);
    else conflict.push(entry);
  }

  // Negated shared terms: a term both texts talk about, but only one of
  // them negates it ("…will not refund…" vs "…refunds are…").
  const proposalNeg = negatedTerms(proposalText);
  const decisionNeg = negatedTerms(decisionText);
  const negationConflicts = sharedStems
    .filter((s) => proposalNeg.has(s) !== decisionNeg.has(s))
    .map((s) => decisionMap.get(s) || proposalMap.get(s))
    .slice(0, 5);

  const conflictEvidence = conflict.length * 2 + Math.min(negationConflicts.length, 2);
  let score;
  if (conflictEvidence > 0) {
    score = Math.round(100 * overlap * Math.min(1, 0.35 + 0.25 * conflictEvidence));
  } else {
    score = Math.round(100 * overlap * 0.3);
  }

  let verdict = 'unrelated';
  if (conflictEvidence > 0 && overlap >= 0.2 && score >= 35) {
    verdict = 'potential-contradiction';
  } else if (overlap >= 0.3) {
    verdict = 'related';
  } else if (overlap >= 0.12) {
    verdict = 'weakly-related';
  }

  const reasons = [];
  if (sharedTerms.length) {
    reasons.push(`Shares terms: ${sharedTerms.slice(0, 8).join(', ')}`);
  }
  for (const c of conflict) {
    reasons.push(
      `Opposite stance on ${c.dimension}: proposal says "${c.proposalSays}" (${c.proposalStance}), past decision says "${c.decisionSays}" (${c.decisionStance})`,
    );
  }
  for (const a of agree) {
    reasons.push(`Consistent stance on ${a.dimension}: both are ${a.proposalStance}`);
  }
  for (const term of negationConflicts) {
    reasons.push(`"${term}" is negated in one text but not the other`);
  }
  if (!reasons.length) reasons.push('No significant overlap found');

  return {
    score,
    verdict,
    topicOverlap: Math.round(overlap * 100) / 100,
    sharedTerms: sharedTerms.slice(0, 12),
    stanceAgree: agree,
    stanceConflict: conflict,
    negationConflicts,
    reasons,
  };
}
