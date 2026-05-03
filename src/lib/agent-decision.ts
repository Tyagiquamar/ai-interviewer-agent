import type { TurnRubricResult } from "@/lib/rubric";
import { RUBRIC_DIMENSION_KEYS, weakestDimensions } from "@/lib/rubric";

export type SteerMode =
  | "clarify_fundamentals"
  | "deeper_problem_solving"
  | "deeper_system_design"
  | "clarify_communication"
  | "probe_edge_case"
  | "advance";

export type AgentDecision = {
  mode: SteerMode;
  reason: string;
  /** One imperative paragraph for the interviewer model. */
  instruction: string;
};

function dimLabel(d: string): string {
  return d.replace(/_/g, " ");
}

/**
 * Rule-based planner after each rubric — Zara-style "what next" without a third LLM call.
 */
export function decideAgentSteer(rubric: TurnRubricResult): AgentDecision {
  const w = weakestDimensions(rubric, 6);
  const min = (keys: typeof RUBRIC_DIMENSION_KEYS) =>
    Math.min(...keys.map((k) => rubric[k]));

  if (rubric.correctness < 5 || rubric.technical_depth < 5) {
    return {
      mode: "clarify_fundamentals",
      reason: "Correctness or technical depth is below bar; risk of weak foundation.",
      instruction: `Ask **one** precise follow-up that forces them to define terms, walk through a minimal concrete example, or correct a shaky claim — stay on the same topic as the phase, do not skip to something new.`,
    };
  }

  if (rubric.problem_solving < 6) {
    return {
      mode: "deeper_problem_solving",
      reason: "Problem decomposition / structure flagged as weak.",
      instruction: `Ask **one** question that makes them break the problem into steps, state assumptions, or compare approaches (trade-offs).`,
    };
  }

  if (rubric.system_design < 6) {
    return {
      mode: "deeper_system_design",
      reason: "System design / scalability signal is weak.",
      instruction: `Ask **one** question about scale, failure modes, bottlenecks, or consistency — grounded in what they already said.`,
    };
  }

  if (rubric.communication < 6) {
    return {
      mode: "clarify_communication",
      reason: "Answer was vague or hard to follow.",
      instruction: `Ask **one** question that requests a sharper structure: e.g. "in three bullets", timeline, or a single flagship example — still one primary question.`,
    };
  }

  const minScore = min(RUBRIC_DIMENSION_KEYS);
  if (minScore < 7 && w.length > 0) {
    return {
      mode: "probe_edge_case",
      reason: `Solid but not strong on ${w[0]}.`,
      instruction: `Push **one** edge case, constraint, or "what would you do differently" tied to ${dimLabel(w[0])} — do not praise the rubric.`,
    };
  }

  return {
    mode: "advance",
    reason: "Answer acceptable on all dimensions; proceed with normal phase plan.",
    instruction: `Continue with the **STRUCTURED COVERAGE** phase: one fresh substantive question aligned with this phase (you may briefly acknowledge their previous answer in one short phrase).`,
  };
}

export function buildAgentSteeringDirective(
  rubric: TurnRubricResult,
  decision: AgentDecision,
): string {
  const weak = weakestDimensions(rubric, 6);
  const weakLine =
    weak.length > 0
      ? `Weakest dimensions on this answer (internal): ${weak.map(dimLabel).join(", ")}.`
      : "No dimension flagged as clearly weak on this answer.";

  return [
    "=== AGENT STEERING (mandatory — from automated scoring of their LAST message; NEVER mention scores, rubrics, or \"evaluation\" to the candidate) ===",
    weakLine,
    `Planner decision: **${decision.mode}** — ${decision.reason}`,
    `Your next interviewer turn MUST: ${decision.instruction}`,
    `Optional angle (paraphrase naturally, do not quote): ${rubric.follow_up_hint}`,
    "=== END AGENT STEERING ===",
  ].join("\n");
}
