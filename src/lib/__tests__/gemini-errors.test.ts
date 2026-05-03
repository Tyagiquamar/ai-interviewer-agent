import { describe, it, expect } from "vitest";
import {
  geminiHttpStatus,
  isGeminiQuotaOrRateLimit,
  parseRetryAfterSeconds,
  geminiErrorIndicatesNoAllocatedQuota,
  geminiFailureMessage,
} from "@/lib/gemini-errors";

describe("geminiHttpStatus", () => {
  it("extracts status from error object", () => {
    expect(geminiHttpStatus({ status: 429 })).toBe(429);
  });

  it("returns undefined for non-numeric status", () => {
    expect(geminiHttpStatus({ status: "not a number" })).toBeUndefined();
  });

  it("returns undefined for null", () => {
    expect(geminiHttpStatus(null)).toBeUndefined();
  });

  it("returns undefined for object without status", () => {
    expect(geminiHttpStatus({ message: "error" })).toBeUndefined();
  });
});

describe("isGeminiQuotaOrRateLimit", () => {
  it("returns true for status 429", () => {
    expect(isGeminiQuotaOrRateLimit({ status: 429 })).toBe(true);
  });

  it("returns true for error message containing 'quota'", () => {
    expect(
      isGeminiQuotaOrRateLimit(new Error("API quota exceeded"))
    ).toBe(true);
  });

  it("returns true for 'rate limit' in message", () => {
    expect(
      isGeminiQuotaOrRateLimit(new Error("Rate limit reached for model"))
    ).toBe(true);
  });

  it("returns true for 'too many requests'", () => {
    expect(
      isGeminiQuotaOrRateLimit(new Error("Too many requests"))
    ).toBe(true);
  });

  it("returns true for 'resource_exhausted'", () => {
    expect(
      isGeminiQuotaOrRateLimit(new Error("RESOURCE_EXHAUSTED"))
    ).toBe(true);
  });

  it("returns false for generic error", () => {
    expect(
      isGeminiQuotaOrRateLimit(new Error("Connection timeout"))
    ).toBe(false);
  });
});

describe("parseRetryAfterSeconds", () => {
  it("parses 'retry in 39.62s'", () => {
    const e = new Error("Please retry in 39.62s after quota resets");
    expect(parseRetryAfterSeconds(e)).toBe(40); // Math.ceil
  });

  it("parses 'retry in 5s'", () => {
    expect(parseRetryAfterSeconds(new Error("retry in 5s"))).toBe(5);
  });

  it("defaults to 60 for 429 without retry text", () => {
    expect(parseRetryAfterSeconds({ status: 429 })).toBe(60);
  });

  it("returns undefined for non-rate-limit error", () => {
    expect(
      parseRetryAfterSeconds(new Error("Something else went wrong"))
    ).toBeUndefined();
  });
});

describe("geminiErrorIndicatesNoAllocatedQuota", () => {
  it("detects 'limit: 0' with 'free_tier'", () => {
    const e = new Error("Quota exceeded: limit: 0, free_tier, model gemini-2.5-flash");
    expect(geminiErrorIndicatesNoAllocatedQuota(e)).toBe(true);
  });

  it("returns false for normal rate limit", () => {
    const e = new Error("Rate limit exceeded, try again later");
    expect(geminiErrorIndicatesNoAllocatedQuota(e)).toBe(false);
  });
});

describe("geminiFailureMessage", () => {
  it("returns quota-specific message for no allocated quota", () => {
    const e = new Error("limit: 0, free_tier exceeded");
    const msg = geminiFailureMessage(e);
    expect(msg).toContain("no available quota");
    expect(msg).toContain("billing");
  });

  it("returns retry message for generic 429", () => {
    const e = new Error("Too many requests. retry in 30s");
    const msg = geminiFailureMessage(e);
    expect(msg).toContain("quota or rate limit");
    expect(msg).toContain("30s");
  });

  it("returns API key message for key errors", () => {
    const e = new Error("Invalid API key provided");
    const msg = geminiFailureMessage(e);
    expect(msg).toContain("GEMINI_API_KEY");
  });

  it("returns generic message for unknown errors", () => {
    const msg = geminiFailureMessage(new Error("Network down"));
    expect(msg).toContain("AI failed to respond");
  });
});
