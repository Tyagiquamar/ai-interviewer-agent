import { describe, it, expect } from "vitest";
import { stripInterviewEndMarker, INTERVIEW_END_MARKER } from "@/lib/interview-end-marker";

describe("INTERVIEW_END_MARKER", () => {
  it("is the expected sentinel string", () => {
    expect(INTERVIEW_END_MARKER).toBe("[[INTERVIEW_END]]");
  });
});

describe("stripInterviewEndMarker", () => {
  it("returns shouldAutoEnd=false when marker is absent", () => {
    const result = stripInterviewEndMarker("Thank you for your time.");
    expect(result.shouldAutoEnd).toBe(false);
    expect(result.text).toBe("Thank you for your time.");
  });

  it("returns shouldAutoEnd=true and strips marker at the end", () => {
    const result = stripInterviewEndMarker(
      "That wraps up our interview. Thank you!  [[INTERVIEW_END]]"
    );
    expect(result.shouldAutoEnd).toBe(true);
    expect(result.text).toBe("That wraps up our interview. Thank you!");
    expect(result.text).not.toContain("[[INTERVIEW_END]]");
  });

  it("handles marker with extra whitespace", () => {
    const result = stripInterviewEndMarker("Done   [[INTERVIEW_END]]   ");
    expect(result.shouldAutoEnd).toBe(true);
    expect(result.text).toBe("Done");
  });

  it("does not strip marker in the middle of text", () => {
    const result = stripInterviewEndMarker(
      "We said [[INTERVIEW_END]] but then continued talking."
    );
    expect(result.shouldAutoEnd).toBe(false);
  });

  it("handles empty string", () => {
    const result = stripInterviewEndMarker("");
    expect(result.shouldAutoEnd).toBe(false);
    expect(result.text).toBe("");
  });

  it("handles marker-only input", () => {
    const result = stripInterviewEndMarker("[[INTERVIEW_END]]");
    expect(result.shouldAutoEnd).toBe(true);
    expect(result.text).toBe("");
  });
});
