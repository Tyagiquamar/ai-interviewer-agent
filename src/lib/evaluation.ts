import { z } from "zod";

const hiringEnum = z.enum(["Yes", "No", "Maybe"]);

export const evaluationReportSchema = z.object({
  overallScore: z
    .number()
    .min(0)
    .max(10)
    .describe("Holistic score out of 10."),
  confidenceScore: z
    .number()
    .min(0)
    .max(1)
    .describe("Confidence in the evaluation based on transcript completeness and evidence quality."),
  strengths: z.array(z.string().min(1)).min(1),
  weaknesses: z.array(z.string().min(1)).min(1),
  riskFlags: z.array(z.string().min(1)).default([]),
  hiringRecommendation: hiringEnum,
  technicalAssessment: z.string().min(1),
  communicationAssessment: z.string().min(1),
  culturalFit: z.string().min(1),
  sentimentAnalysis: z.string().min(1),
  performanceSummary: z.string().min(1),
  detailedReasoning: z.string().min(1),
  missingEvidence: z.array(z.string().min(1)).default([]),
  nextRoundFocus: z.array(z.string().min(1)).default([]),
  consistencyAnalysis: z.array(z.string().min(1)).min(1),
  evidenceQuotes: z
    .array(
      z.object({
        claim: z.string().min(1),
        quote: z.string().min(1),
      }),
    )
    .min(3),
  scoreJustification: z.string().min(1),
  confidenceVsCompetence: z.string().min(1).optional(),
});

export type EvaluationReport = z.infer<typeof evaluationReportSchema>;

export function parseEvaluationJson(raw: unknown) {
  if (typeof raw === "string") {
    try {
      return evaluationReportSchema.parse(JSON.parse(raw));
    } catch {
      throw new Error("Invalid evaluation JSON string");
    }
  }
  return evaluationReportSchema.parse(raw);
}

export function safeParseEvaluation(raw: unknown) {
  if (typeof raw === "string") {
    try {
      return evaluationReportSchema.safeParse(JSON.parse(raw));
    } catch {
      return { success: false as const, error: new z.ZodError([]) };
    }
  }
  return evaluationReportSchema.safeParse(raw);
}
