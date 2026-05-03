"use client";

export function TypingIndicator() {
  return (
    <div className="flex w-full justify-start">
      <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-[var(--border)] bg-[var(--card)] px-4 py-3 shadow-sm sm:max-w-[75%]">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Interviewer
        </p>
        <div
          className="mt-3 flex items-center gap-1.5 pl-0.5"
          aria-label="Interviewer is typing"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400 [animation-delay:0ms]" />
          <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400 [animation-delay:200ms]" />
          <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400 [animation-delay:400ms]" />
        </div>
      </div>
    </div>
  );
}
