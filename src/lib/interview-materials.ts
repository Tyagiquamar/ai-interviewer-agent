/** Limits keep prompts within model context; adjust if needed. */
export const MAX_JOB_DESCRIPTION_CHARS = 14_000;
export const MAX_RESUME_CHARS = 28_000;

export type InterviewMaterials = {
  jobDescription: string;
  resumeText: string;
};

export function sanitizeInterviewMaterials(input: {
  jobDescription?: string | null;
  resumeText?: string | null;
}): InterviewMaterials {
  const jobDescription = (input.jobDescription ?? "")
    .trim()
    .slice(0, MAX_JOB_DESCRIPTION_CHARS);
  const resumeText = (input.resumeText ?? "")
    .trim()
    .slice(0, MAX_RESUME_CHARS);
  return { jobDescription, resumeText };
}

export function hasInterviewMaterials(m: InterviewMaterials): boolean {
  return Boolean(m.jobDescription.length || m.resumeText.length);
}
