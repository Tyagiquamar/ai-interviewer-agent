/** First interviewer line is static (no Gemini call) so every session opens the same way. */

import { getInterviewerName } from "@/lib/interviewer-persona";

function openingRest(): string {
  const interviewer = getInterviewerName();
  return `thanks for joining us today. I'm ${interviewer}, your interviewer for this session. To begin, could you give a brief introduction of yourself and what you're looking for in your next role?`;
}

/** Optional first name from setup form, e.g. "Hi Mohd, …" */
export function buildStaticOpeningMessage(candidateFirstName?: string | null): string {
  const name = candidateFirstName?.trim().slice(0, 80);
  const rest = openingRest();
  if (name) {
    return `Hi ${name}, ${rest}`;
  }
  return `Hi, ${rest}`;
}

export function sanitizeCandidateFirstName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().slice(0, 80);
  if (!s) return undefined;
  const cleaned = s.replace(/[^\p{L}\p{N}\s'.-]/gu, "").trim();
  return cleaned || undefined;
}
