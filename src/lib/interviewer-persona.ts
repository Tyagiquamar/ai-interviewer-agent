/**
 * Named interviewer persona (opening line, prompts, chat labels).
 * Override with NEXT_PUBLIC_INTERVIEWER_NAME (e.g. "Alex").
 */

export const DEFAULT_INTERVIEWER_NAME = "Morgan";

function sanitizePersonaName(raw: string): string {
  const cleaned = raw.replace(/[^\p{L}\p{N}\s'.-]/gu, "").trim().slice(0, 40);
  return cleaned || DEFAULT_INTERVIEWER_NAME;
}

export function getInterviewerName(): string {
  const fromEnv =
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_INTERVIEWER_NAME?.trim()
      : undefined;
  return sanitizePersonaName(fromEnv || DEFAULT_INTERVIEWER_NAME);
}
