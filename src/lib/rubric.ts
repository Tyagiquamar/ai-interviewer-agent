import { z } from "zod";

/** Fixed scoring dimensions (0–10) — same scale every turn for comparability. */
export const RUBRIC_DIMENSION_KEYS = [
  "technical_depth",
  "problem_solving",
  "system_design",
  "communication",
  "correctness",
] as const;

export type RubricDimension = (typeof RUBRIC_DIMENSION_KEYS)[number];

export const turnRubricResultSchema = z.object({
  technical_depth: z.number().min(0).max(10),
  problem_solving: z.number().min(0).max(10),
  system_design: z.number().min(0).max(10),
  communication: z.number().min(0).max(10),
  correctness: z.number().min(0).max(10),
  strengths: z.array(z.string().min(1)).min(1),
  weaknesses: z.array(z.string().min(1)).min(1),
  /** Suggested follow-up angle (machine-only; interviewer may paraphrase). */
  follow_up_hint: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

export type TurnRubricResult = z.infer<typeof turnRubricResultSchema>;

export function parseTurnRubricResult(raw: unknown): TurnRubricResult {
  return turnRubricResultSchema.parse(raw);
}

export function averageRubricScore(r: TurnRubricResult): number {
  const vals = RUBRIC_DIMENSION_KEYS.map((k) => r[k]);
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Dimensions at or below threshold for this answer. */
export function weakestDimensions(r: TurnRubricResult, threshold = 6): RubricDimension[] {
  return RUBRIC_DIMENSION_KEYS.filter((k) => r[k] < threshold);
}
