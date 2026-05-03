import { describe, it, expect } from "vitest";
import {
  parseEvaluationJson,
  safeParseEvaluation,
  type EvaluationReport,
} from "@/lib/evaluation";

function validEvaluation(): EvaluationReport {
  return {
    overallScore: 7.5,
    confidenceScore: 0.85,
    strengths: ["Strong backend knowledge"],
    weaknesses: ["Limited system design experience"],
    riskFlags: [],
    hiringRecommendation: "Maybe",
    technicalAssessment: "Solid fundamentals with room for growth.",
    communicationAssessment: "Clear and concise answers.",
    culturalFit: "Team-oriented.",
    sentimentAnalysis: "Positive and engaged throughout.",
    performanceSummary: "Above average for this level.",
    detailedReasoning: "The candidate demonstrated strong coding knowledge...",
    missingEvidence: [],
    nextRoundFocus: ["System design deep dive"],
    consistencyAnalysis: [
      "The candidate's self-rating was broadly aligned with their backend examples.",
    ],
    evidenceQuotes: [
      { claim: "Backend experience", quote: "I worked on backend services" },
      { claim: "Communication clarity", quote: "I would break it into modules" },
      { claim: "Growth area", quote: "I have limited system design exposure" },
    ],
    scoreJustification:
      "A 7.5 is appropriate because technical depth and communication were solid, while system design evidence was limited.",
    confidenceVsCompetence:
      "The candidate sounded confident, and the technical examples mostly supported that confidence.",
  };
}

describe("parseEvaluationJson", () => {
  it("parses a valid evaluation object", () => {
    const result = parseEvaluationJson(validEvaluation());
    expect(result.overallScore).toBe(7.5);
    expect(result.hiringRecommendation).toBe("Maybe");
  });

  it("parses a valid JSON string", () => {
    const result = parseEvaluationJson(JSON.stringify(validEvaluation()));
    expect(result.overallScore).toBe(7.5);
  });

  it("throws on invalid object", () => {
    expect(() => parseEvaluationJson({ foo: "bar" })).toThrow();
  });

  it("throws on invalid JSON string", () => {
    expect(() => parseEvaluationJson('{"invalid": true}')).toThrow();
  });

  it("throws on unparseable string", () => {
    expect(() => parseEvaluationJson("not json")).toThrow();
  });

  it("validates score ranges", () => {
    const data = validEvaluation();
    data.overallScore = 15; // out of range
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("validates hiring recommendation enum", () => {
    const data = { ...validEvaluation(), hiringRecommendation: "Definitely" };
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("requires non-empty strengths", () => {
    const data = { ...validEvaluation(), strengths: [] };
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("requires non-empty weaknesses", () => {
    const data = { ...validEvaluation(), weaknesses: [] };
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("requires score justification", () => {
    const data = { ...validEvaluation() } as Partial<EvaluationReport>;
    delete data.scoreJustification;
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("requires consistency analysis", () => {
    const data = { ...validEvaluation() } as Partial<EvaluationReport>;
    delete data.consistencyAnalysis;
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("requires at least 3 evidence quotes", () => {
    const data = { ...validEvaluation(), evidenceQuotes: [] };
    expect(() => parseEvaluationJson(data)).toThrow();
  });

  it("accepts required evidence and consistency fields", () => {
    const result = parseEvaluationJson(validEvaluation());
    expect(result.evidenceQuotes).toHaveLength(3);
    expect(result.consistencyAnalysis?.[0]).toContain("self-rating");
    expect(result.scoreJustification).toContain("7.5");
  });
});

describe("safeParseEvaluation", () => {
  it("returns success for valid data", () => {
    const result = safeParseEvaluation(validEvaluation());
    expect(result.success).toBe(true);
  });

  it("returns failure for invalid data without throwing", () => {
    const result = safeParseEvaluation({ foo: "bar" });
    expect(result.success).toBe(false);
  });

  it("returns failure for invalid JSON string without throwing", () => {
    const result = safeParseEvaluation("not json");
    expect(result.success).toBe(false);
  });

  it("accepts Yes, No, Maybe for hiringRecommendation", () => {
    for (const rec of ["Yes", "No", "Maybe"] as const) {
      const data = { ...validEvaluation(), hiringRecommendation: rec };
      const result = safeParseEvaluation(data);
      expect(result.success).toBe(true);
    }
  });
});
