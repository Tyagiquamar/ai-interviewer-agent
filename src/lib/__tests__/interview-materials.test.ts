import { describe, it, expect } from "vitest";
import {
  sanitizeInterviewMaterials,
  hasInterviewMaterials,
  MAX_JOB_DESCRIPTION_CHARS,
  MAX_RESUME_CHARS,
} from "@/lib/interview-materials";

describe("sanitizeInterviewMaterials", () => {
  it("trims whitespace from both fields", () => {
    const result = sanitizeInterviewMaterials({
      jobDescription: "  Backend developer  ",
      resumeText: "  3 years experience  ",
    });
    expect(result.jobDescription).toBe("Backend developer");
    expect(result.resumeText).toBe("3 years experience");
  });

  it("coerces null and undefined to empty string", () => {
    const result = sanitizeInterviewMaterials({
      jobDescription: null,
      resumeText: undefined,
    });
    expect(result.jobDescription).toBe("");
    expect(result.resumeText).toBe("");
  });

  it("handles missing fields entirely", () => {
    const result = sanitizeInterviewMaterials({});
    expect(result.jobDescription).toBe("");
    expect(result.resumeText).toBe("");
  });

  it("truncates job description to MAX_JOB_DESCRIPTION_CHARS", () => {
    const long = "x".repeat(MAX_JOB_DESCRIPTION_CHARS + 500);
    const result = sanitizeInterviewMaterials({ jobDescription: long });
    expect(result.jobDescription.length).toBe(MAX_JOB_DESCRIPTION_CHARS);
  });

  it("truncates resume to MAX_RESUME_CHARS", () => {
    const long = "y".repeat(MAX_RESUME_CHARS + 500);
    const result = sanitizeInterviewMaterials({ resumeText: long });
    expect(result.resumeText.length).toBe(MAX_RESUME_CHARS);
  });
});

describe("hasInterviewMaterials", () => {
  it("returns true when job description is present", () => {
    expect(
      hasInterviewMaterials({ jobDescription: "something", resumeText: "" })
    ).toBe(true);
  });

  it("returns true when resume text is present", () => {
    expect(
      hasInterviewMaterials({ jobDescription: "", resumeText: "something" })
    ).toBe(true);
  });

  it("returns true when both are present", () => {
    expect(
      hasInterviewMaterials({
        jobDescription: "jd",
        resumeText: "resume",
      })
    ).toBe(true);
  });

  it("returns false when both are empty", () => {
    expect(
      hasInterviewMaterials({ jobDescription: "", resumeText: "" })
    ).toBe(false);
  });
});
