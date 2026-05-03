import {
  RUBRIC_DIMENSION_KEYS,
  type TurnRubricResult,
  averageRubricScore,
  weakestDimensions,
} from "@/lib/rubric";
import { z } from "zod";

const skillKeys = RUBRIC_DIMENSION_KEYS;

export type AgentSkillKey = (typeof RUBRIC_DIMENSION_KEYS)[number];

const turnLogEntrySchema = z.object({
  at: z.string(),
  avg_score: z.number(),
  steer_mode: z.string(),
  weak_dims: z.array(z.string()),
});

export const agentStateSchema = z.object({
  version: z.literal(1).default(1),
  /** Exponential moving average per skill (0–10). */
  skills: z.record(z.string(), z.number()),
  turns_evaluated: z.number().int().min(0).default(0),
  last_rubric_avg: z.number().optional(),
  last_weak_dims: z.array(z.string()).default([]),
  /** Rolling log for final report (newest last, capped server-side). */
  turn_log: z.array(turnLogEntrySchema).default([]),
});

export type AgentState = z.infer<typeof agentStateSchema>;

const MAX_TURN_LOG = 24;
const EMA_ALPHA = 0.38;

export function defaultAgentState(): AgentState {
  const skills: Record<string, number> = {};
  for (const k of skillKeys) skills[k] = 5;
  return {
    version: 1,
    skills,
    turns_evaluated: 0,
    turn_log: [],
    last_weak_dims: [],
  };
}

export function parseAgentState(raw: unknown): AgentState {
  if (raw == null) return defaultAgentState();
  const base = defaultAgentState();
  const merged = { ...base, ...(typeof raw === "object" && raw !== null ? raw : {}) };
  const zod = agentStateSchema.safeParse(merged);
  return zod.success ? zod.data : base;
}

export function updateAgentStateWithRubric(
  prev: AgentState,
  rubric: TurnRubricResult,
  steerMode: string,
): AgentState {
  const skills = { ...prev.skills };
  for (const k of skillKeys) {
    const score = rubric[k];
    const old = typeof skills[k] === "number" ? skills[k] : 5;
    skills[k] = Math.round((EMA_ALPHA * score + (1 - EMA_ALPHA) * old) * 100) / 100;
  }

  const weak = weakestDimensions(rubric, 6).map((d) => d);
  const entry = {
    at: new Date().toISOString(),
    avg_score: Math.round(averageRubricScore(rubric) * 100) / 100,
    steer_mode: steerMode,
    weak_dims: weak,
  };

  const turn_log = [...prev.turn_log, entry].slice(-MAX_TURN_LOG);

  return {
    ...prev,
    version: 1,
    skills,
    turns_evaluated: prev.turns_evaluated + 1,
    last_rubric_avg: averageRubricScore(rubric),
    last_weak_dims: weak,
    turn_log,
  };
}

/** Human-readable aggregate for final evaluator prompt. */
export function formatAgentStateForFinalReport(state: AgentState): string {
  const lines: string[] = [];
  lines.push("PER-TURN RUBRIC ROLLUP (machine-scored during interview; use as prior, transcript remains primary):");
  lines.push(
    `Skill EMA (0–10): ${skillKeys.map((k) => `${k}=${state.skills[k]?.toFixed(1) ?? "?"}`).join(", ")}`,
  );
  lines.push(`Turns rubric-evaluated: ${state.turns_evaluated}`);
  if (state.turn_log.length > 0) {
    lines.push("Recent turns (avg, steer, weak dimensions):");
    for (const t of state.turn_log.slice(-8)) {
      lines.push(
        `- ${t.at}: avg=${t.avg_score} | steer=${t.steer_mode} | weak=[${t.weak_dims.join(", ")}]`,
      );
    }
  }
  return lines.join("\n");
}
