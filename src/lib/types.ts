import type { EvaluationReport } from "./evaluation";

export type InterviewStatus = "active" | "completed";

export type MessageRole = "user" | "assistant" | "system";

export type ChatMessage = {
  id: string;
  role: Exclude<MessageRole, "system"> | MessageRole;
  content: string;
  created_at: string;
};

export type { EvaluationReport };

export type InterviewSessionRow = {
  id: string;
  status: InterviewStatus;
  created_at: string;
  updated_at: string;
  evaluation_json: EvaluationReport | null;
};
