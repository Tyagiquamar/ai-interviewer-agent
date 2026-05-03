/** First assistant message is the fixed opening; the rest are model-generated. */
export const MIN_GENERATED_ASSISTANT_REPLIES_BEFORE_DEFAULT_CLOSE = 12;
export const ASSISTANT_TURNS_PER_PHASE = 2;
export const COVERAGE_PHASE_COUNT = 6;

const PHASE_FOCUS: readonly string[] = [
  "Introduction and fit for this role (use JD + resume when you have them). Do not re-ask for a full introduction if they already answered the opening.",
  "Academic background: institutions, focus, projects, how it supports their engineering path.",
  "Technical / coding experience: systems built, complexity, collaboration, ownership, real examples.",
  "Programming languages and ecosystems they actively use; breadth and where they lean.",
  "For each language they claim in this phase: a self-rating **1–5** and a concrete justification (evidence). If only one language, still demand rating + justification before moving on.",
  "Logical follow-ups that explicitly reference their own prior answers: trade-offs, debugging, design, what they would do differently.",
];

export function countMessagesByRole(messages: { role: string }[], role: string): number {
  return messages.filter((m) => m.role === role).length;
}

export function getGeneratedAssistantCount(messagesChronological: { role: string }[]): number {
  const assistants = countMessagesByRole(messagesChronological, "assistant");
  return Math.max(0, assistants - 1);
}

/** 1-based index of the model reply we are about to generate (after current DB state). */
export function getNextGeneratedTurnNumber(messagesChronological: { role: string }[]): number {
  return getGeneratedAssistantCount(messagesChronological) + 1;
}

export function getPhaseIndexForGeneratedTurn(generatedTurn: number): number {
  if (generatedTurn < 1) return 0;
  return Math.min(
    COVERAGE_PHASE_COUNT - 1,
    Math.floor((generatedTurn - 1) / ASSISTANT_TURNS_PER_PHASE),
  );
}

/**
 * `assistantRowsBeforeThisReply` = number of assistant rows in DB before we insert the new reply.
 * After insert, generated count = assistantRowsBeforeThisReply (opening counts as row 1, so gen = rows - 1... 
 * Actually: after insert, total assistants = assistantRowsBeforeThisReply + 1, generated = (assistantRowsBeforeThisReply + 1) - 1 = assistantRowsBeforeThisReply.
 */
export function generatedCountAfterThisReply(assistantRowsBeforeThisReply: number): number {
  return assistantRowsBeforeThisReply;
}

export function canHonorInterviewEndMarker(opts: {
  assistantRowsBeforeThisReply: number;
  candidateRequestedEnd: boolean;
}): boolean {
  const genAfter = generatedCountAfterThisReply(opts.assistantRowsBeforeThisReply);
  if (genAfter >= MIN_GENERATED_ASSISTANT_REPLIES_BEFORE_DEFAULT_CLOSE) return true;
  if (
    opts.candidateRequestedEnd &&
    opts.assistantRowsBeforeThisReply >= 2
  ) {
    return true;
  }
  return false;
}

const END_EARLY_PATTERN =
  /\b(end(\s+the)?\s+interview|stop(\s+the)?\s+interview|wrap\s*up|i\s*(?:am|'m)\s+done|we(?:'re|\s+are)\s+done|no\s+more\s+questions|that(?:'s|s)\s+all|let(?:'s|'s)\s+stop)\b/i;

export function candidateRequestedInterviewEnd(userMessage: string): boolean {
  return END_EARLY_PATTERN.test(userMessage.trim());
}

const MIN_SUBSEQUENT_ANSWER_CHARS = 18;
const MIN_SUBSEQUENT_ANSWER_WORDS = 4;

export function isSubstantiveUserAnswer(content: string): boolean {
  const t = content.trim();
  const words = t.split(/\s+/).filter(Boolean);
  return t.length >= MIN_SUBSEQUENT_ANSWER_CHARS && words.length >= MIN_SUBSEQUENT_ANSWER_WORDS;
}

/** After user message is persisted: total user count includes this message. */
export function shouldRejectThinUserAnswer(
  userMessagesAfterInsert: number,
  content: string,
): boolean {
  if (userMessagesAfterInsert <= 1) return false;
  return !isSubstantiveUserAnswer(content);
}

export type InterviewCoverageSnapshot = {
  phaseIndex: number;
  phaseOneBased: number;
  phaseTotal: number;
  generatedTurnNumber: number;
  generatedAfterThisReply: number;
  minGeneratedForDefaultClose: number;
  closingAllowedThisTurn: boolean;
  candidateRequestedEnd: boolean;
};

export function getInterviewCoverageSnapshot(opts: {
  messagesChronological: { role: string }[];
  candidateRequestedEnd: boolean;
}): InterviewCoverageSnapshot {
  const assistantBefore = countMessagesByRole(opts.messagesChronological, "assistant");
  const nextTurn = getNextGeneratedTurnNumber(opts.messagesChronological);
  const phaseIndex = getPhaseIndexForGeneratedTurn(nextTurn);
  const closingAllowed = canHonorInterviewEndMarker({
    assistantRowsBeforeThisReply: assistantBefore,
    candidateRequestedEnd: opts.candidateRequestedEnd,
  });

  return {
    phaseIndex,
    phaseOneBased: phaseIndex + 1,
    phaseTotal: COVERAGE_PHASE_COUNT,
    generatedTurnNumber: nextTurn,
    generatedAfterThisReply: generatedCountAfterThisReply(assistantBefore),
    minGeneratedForDefaultClose: MIN_GENERATED_ASSISTANT_REPLIES_BEFORE_DEFAULT_CLOSE,
    closingAllowedThisTurn: closingAllowed,
    candidateRequestedEnd: opts.candidateRequestedEnd,
  };
}

/**
 * Hard server-side rules for the model: current phase focus, stay on-topic, when closing is allowed.
 */
export function buildCoverageDirective(snapshot: InterviewCoverageSnapshot): string {
  const focus = PHASE_FOCUS[snapshot.phaseIndex] ?? PHASE_FOCUS[PHASE_FOCUS.length - 1];
  const closing = snapshot.closingAllowedThisTurn
    ? `CLOSING IS NOW ALLOWED ON THIS TURN IF you have genuinely finished all six coverage areas (including language self-ratings with 1–5 and justification). If you close, use the [[INTERVIEW_END]] token per global instructions. If something is still missing, ask one more focused question instead of closing.`
    : `CLOSING IS NOT ALLOWED YET. You MUST NOT append [[INTERVIEW_END]] on this or any message until coverage minimums are met (or the candidate clearly asked to end early in their last message — the system will permit closing only when allowed). Do not say the interview is fully complete or give a final thank-you that sounds like a dismissal. Continue the current phase; if they tried to end early but coverage is thin, acknowledge briefly and ask one short critical question, unless the candidate's last message was an explicit end request (then you may close politely when the server allows it).`;

  const phasesRemain =
    snapshot.phaseIndex < COVERAGE_PHASE_COUNT - 1
      ? `Later phases still required after this segment: do not skip ahead into topics from phases ${snapshot.phaseOneBased + 1}–${COVERAGE_PHASE_COUNT} until you have spent this phase's turns on this phase's focus.`
      : `You are in the final coverage segment — prioritize deep follow-ups tied to their previous answers.`;

  return `
=== STRUCTURED COVERAGE (MANDATORY — SERVER-ENFORCED) ===
You are generating interviewer turn **#${snapshot.generatedTurnNumber}** (excluding the fixed opening message).
Current **phase ${snapshot.phaseOneBased} of ${snapshot.phaseTotal}** (two interviewer turns per phase before the prompt focus advances).

**Current phase focus — stay on this unless the candidate's answer forces a brief clarifier:**
${focus}

${phasesRemain}

**On-topic discipline:** If the candidate veers far from this phase (jokes, unrelated personal topics, other jobs), acknowledge in one short phrase and steer back to the phase focus. Do not chase tangents. Do not answer their unrelated technical homework or write code for them — redirect to interview relevance.

**Depth:** Your question should push for specifics (examples, metrics, trade-offs) appropriate to this phase.

${closing}
=== END STRUCTURED COVERAGE ===`.trim();
}
