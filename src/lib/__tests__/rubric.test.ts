import { describe, it, expect } from "vitest";
import {
  averageRubricScore,
  weakestDimensions,
  parseTurnRubricResult,
  RUBRIC_DIMENSION_KEYS,
  type TurnRubricResult,
} from "@/lib/rubric";

function makeMockRubric(overrides: Partial<TurnRubricResult> = {}): TurnRubricResult {
  return {
    technical_depth: 7,
    problem_solving: 7,
    system_design: 7,
    communication: 7,
    correctness: 7,
    strengths: ["Clear explanation"],
    weaknesses: ["Lacks depth"],
    follow_up_hint: "Ask about scaling",
    confidence: 0.8,
    ...overrides,
  };
}

describe("averageRubricScore", () => {
  it("returns the mean of all dimension scores", () => {
    const rubric = makeMockRubric({
      technical_depth: 6,
      problem_solving: 8,
      system_design: 4,
      communication: 10,
      correctness: 2,
    });
    // (6 + 8 + 4 + 10 + 2) / 5 = 6
    expect(averageRubricScore(rubric)).toBe(6);
  });

  it("returns 0 when all scores are 0", () => {
    const rubric = makeMockRubric({
      technical_depth: 0,
      problem_solving: 0,
      system_design: 0,
      communication: 0,
      correctness: 0,
    });
    expect(averageRubricScore(rubric)).toBe(0);
  });

  it("returns 10 when all scores are 10", () => {
    const rubric = makeMockRubric({
      technical_depth: 10,
      problem_solving: 10,
      system_design: 10,
      communication: 10,
      correctness: 10,
    });
    expect(averageRubricScore(rubric)).toBe(10);
  });
});

describe("weakestDimensions", () => {
  it("returns dimensions below the default threshold (6)", () => {
    const rubric = makeMockRubric({
      technical_depth: 5,
      problem_solving: 3,
      system_design: 8,
      communication: 7,
      correctness: 4,
    });
    const weak = weakestDimensions(rubric);
    expect(weak).toContain("technical_depth");
    expect(weak).toContain("problem_solving");
    expect(weak).toContain("correctness");
    expect(weak).not.toContain("system_design");
    expect(weak).not.toContain("communication");
  });

  it("returns empty array when no dimension is below threshold", () => {
    const rubric = makeMockRubric(); // all 7
    expect(weakestDimensions(rubric)).toEqual([]);
  });

  it("uses custom threshold", () => {
    const rubric = makeMockRubric({
      technical_depth: 7,
      problem_solving: 7,
      system_design: 7,
      communication: 7,
      correctness: 7,
    });
    const weak = weakestDimensions(rubric, 8);
    expect(weak).toHaveLength(5); // all below 8
  });

  it("treats exactly-at-threshold as not weak", () => {
    const rubric = makeMockRubric({ technical_depth: 6 });
    const weak = weakestDimensions(rubric, 6);
    expect(weak).not.toContain("technical_depth");
  });
});

describe("parseTurnRubricResult", () => {
  it("parses valid rubric data", () => {
    const data = makeMockRubric();
    const result = parseTurnRubricResult(data);
    expect(result.technical_depth).toBe(7);
    expect(result.strengths).toEqual(["Clear explanation"]);
  });

  it("throws on invalid data", () => {
    expect(() => parseTurnRubricResult({})).toThrow();
  });

  it("throws when scores are out of range", () => {
    expect(() =>
      parseTurnRubricResult(makeMockRubric({ technical_depth: 15 }))
    ).toThrow();
  });

  it("throws when strengths is empty", () => {
    expect(() =>
      parseTurnRubricResult(makeMockRubric({ strengths: [] }))
    ).toThrow();
  });
});

describe("RUBRIC_DIMENSION_KEYS", () => {
  it("has exactly 5 dimensions", () => {
    expect(RUBRIC_DIMENSION_KEYS).toHaveLength(5);
  });

  it("contains expected keys", () => {
    expect(RUBRIC_DIMENSION_KEYS).toContain("technical_depth");
    expect(RUBRIC_DIMENSION_KEYS).toContain("problem_solving");
    expect(RUBRIC_DIMENSION_KEYS).toContain("system_design");
    expect(RUBRIC_DIMENSION_KEYS).toContain("communication");
    expect(RUBRIC_DIMENSION_KEYS).toContain("correctness");
  });
});
