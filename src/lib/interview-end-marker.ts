/** Appended only by the model when the closing turn is fully delivered; stripped before storage/display. */
export const INTERVIEW_END_MARKER = "[[INTERVIEW_END]]";

export function stripInterviewEndMarker(reply: string): {
  text: string;
  shouldAutoEnd: boolean;
} {
  const pattern = /\s*\[\[INTERVIEW_END\]\]\s*$/;
  if (!pattern.test(reply)) {
    return { text: reply.trim(), shouldAutoEnd: false };
  }
  const text = reply.replace(pattern, "").trim();
  return { text, shouldAutoEnd: true };
}
