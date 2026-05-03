import { describe, it, expect } from "vitest";
import {
  buildStaticOpeningMessage,
  sanitizeCandidateFirstName,
} from "@/lib/static-opening";

describe("buildStaticOpeningMessage", () => {
  it("includes the candidate name when provided", () => {
    const msg = buildStaticOpeningMessage("Mohd");
    expect(msg).toMatch(/^Hi Mohd,/);
    expect(msg).toContain("interviewer for this session");
  });

  it("uses generic greeting when name is not provided", () => {
    const msg = buildStaticOpeningMessage();
    expect(msg).toMatch(/^Hi,/);
    expect(msg).toContain("interviewer for this session");
  });

  it("uses generic greeting for empty string", () => {
    const msg = buildStaticOpeningMessage("");
    expect(msg).toMatch(/^Hi,/);
  });

  it("uses generic greeting for whitespace-only name", () => {
    const msg = buildStaticOpeningMessage("   ");
    expect(msg).toMatch(/^Hi,/);
  });

  it("always asks for a brief introduction", () => {
    const msg = buildStaticOpeningMessage("Alice");
    expect(msg).toContain("brief introduction");
  });
});

describe("sanitizeCandidateFirstName", () => {
  it("returns the trimmed name for valid input", () => {
    expect(sanitizeCandidateFirstName("Alice")).toBe("Alice");
  });

  it("strips special characters", () => {
    const result = sanitizeCandidateFirstName("Al!ce@#");
    expect(result).toBe("Alce");
  });

  it("allows hyphens and apostrophes", () => {
    expect(sanitizeCandidateFirstName("O'Brien")).toBe("O'Brien");
    expect(sanitizeCandidateFirstName("Mary-Jane")).toBe("Mary-Jane");
  });

  it("returns undefined for empty string", () => {
    expect(sanitizeCandidateFirstName("")).toBeUndefined();
  });

  it("returns undefined for whitespace-only", () => {
    expect(sanitizeCandidateFirstName("   ")).toBeUndefined();
  });

  it("returns undefined for non-string input", () => {
    expect(sanitizeCandidateFirstName(123)).toBeUndefined();
    expect(sanitizeCandidateFirstName(null)).toBeUndefined();
    expect(sanitizeCandidateFirstName(undefined)).toBeUndefined();
  });

  it("truncates to 80 characters", () => {
    const long = "A".repeat(100);
    const result = sanitizeCandidateFirstName(long);
    expect(result!.length).toBeLessThanOrEqual(80);
  });
});
