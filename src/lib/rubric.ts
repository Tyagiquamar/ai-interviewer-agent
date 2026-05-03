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

/** Coerce Gemini output into something Zod can accept (truncated JSON, empty arrays, etc.). */
export function normalizeTurnRubricPayload(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }
  const o = raw as Record<string, unknown>;
  const out = { ...o };

  const strList = (v: unknown): string[] => {
    if (!Array.isArray(v)) return [];
    return v
      .filter((x) => typeof x === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  };

  let strengths = strList(out.strengths);
  let weaknesses = strList(out.weaknesses);
  if (strengths.length === 0) {
    strengths = ["Insufficient model output to list strengths for this answer."];
  }
  if (weaknesses.length === 0) {
    weaknesses = ["Insufficient model output to list weaknesses for this answer."];
  }
  out.strengths = strengths;
  out.weaknesses = weaknesses;

  const hint =
    typeof out.follow_up_hint === "string" && out.follow_up_hint.trim().length > 0
      ? out.follow_up_hint.trim()
      : "Ask the candidate to elaborate on their most concrete technical claim from this answer.";
  out.follow_up_hint = hint;

  const clampNum = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  };

  for (const k of RUBRIC_DIMENSION_KEYS) {
    out[k] = clampNum(out[k], 0, 10, 5);
  }
  out.confidence = clampNum(out.confidence, 0, 1, 0.5);

  return out;
}

export function parseTurnRubricResult(raw: unknown): TurnRubricResult {
  return turnRubricResultSchema.parse(normalizeTurnRubricPayload(raw));
}

export function averageRubricScore(r: TurnRubricResult): number {
  const vals = RUBRIC_DIMENSION_KEYS.map((k) => r[k]);
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Dimensions at or below threshold for this answer. */
export function weakestDimensions(r: TurnRubricResult, threshold = 6): RubricDimension[] {
  return RUBRIC_DIMENSION_KEYS.filter((k) => r[k] < threshold);
}
