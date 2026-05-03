"use client";

import { Bot, User } from "lucide-react";

export function ChatBubble({
  role,
  content,
  showTypingCursor,
  interviewerName,
}: {
  role: "user" | "assistant";
  content: string;
  showTypingCursor?: boolean;
  /** Shown for assistant bubbles (e.g. "Morgan"). */
  interviewerName?: string;
}) {
  const isUser = role === "user";
  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm sm:max-w-[75%] ${isUser
            ? "rounded-br-md bg-[var(--accent)] text-white"
            : "rounded-bl-md border border-[var(--border)] bg-[var(--card)] text-slate-800"
          }`}
      >
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide opacity-80">
          {isUser ? (
            <User className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <Bot className="h-3.5 w-3.5" aria-hidden />
          )}
          {isUser
            ? "You"
            : interviewerName?.trim()
              ? `Interviewer (${interviewerName.trim()})`
              : "Interviewer"}
        </p>
        <p className="mt-2 whitespace-pre-wrap">
          {content}
          {showTypingCursor ? (
            <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-slate-600 align-text-bottom" />
          ) : null}
        </p>
      </div>
    </div>
  );
}
