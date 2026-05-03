import { InterviewSetupForm } from "@/components/InterviewSetupForm";
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Database,
  FileSearch,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";

export default function HomePage() {
  const features = [
    {
      icon: FileSearch,
      title: "JD & resume aware",
      body: "Use a job description and resume so the interview can probe role fit, project claims, and gaps with context.",
    },
    {
      icon: ClipboardList,
      title: "Coverage enforced",
      body: "The server tracks mandatory areas and blocks final evaluation until the interview has enough evidence.",
    },
    {
      icon: BarChart3,
      title: "Evaluation report",
      body: "Scores, risks, communication signal, culture fit, and next-round focus are grounded in the transcript.",
    },
  ];

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <span className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
              <MessageSquareText className="h-4 w-4" aria-hidden />
            </span>
            AI Interviewer
          </span>
          <span className="text-xs text-[var(--muted)]">Structured technical screening</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-10 sm:px-6 sm:py-14">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Transcript-grounded screening
            </div>
            <h1 className="mt-5 max-w-3xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
              Structured AI interviews with report-ready evidence.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--muted)] sm:text-lg">
              Start a technical interview, keep the AI in interviewer mode, enforce required
              coverage, and generate a hiring-style evaluation from the stored transcript.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                ["6", "required areas"],
                ["1-5", "language ratings"],
                ["10", "point final score"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-xl border border-[var(--border)] bg-slate-50 px-4 py-3">
                  <p className="text-xl font-semibold text-slate-950">{value}</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">{label}</p>
                </div>
              ))}
            </div>
          <InterviewSetupForm />
        </section>

        <section className="mt-6 rounded-2xl border border-[var(--border)] bg-slate-950 p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden />
            What the evaluator sees
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              "Full candidate/interviewer transcript",
              "Verified coverage checklist",
              "Strengths and weaknesses",
              "Technical and communication assessment",
              "Hiring recommendation with risks",
            ].map((item) => (
              <div key={item} className="flex gap-3 rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-6 flex justify-center sm:justify-start">
          <Link
            href="#how-it-works"
            className="text-sm font-medium text-[var(--accent)] underline-offset-4 hover:underline"
          >
            How it works
          </Link>
        </div>

        <section id="how-it-works" className="mt-10 grid gap-4 sm:grid-cols-3">
          {features.map((c) => (
            <div
              key={c.title}
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-muted)] text-[var(--accent)]">
                <c.icon className="h-5 w-5" aria-hidden />
              </div>
              <h2 className="font-semibold text-slate-900">{c.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{c.body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-[var(--border)] py-6 text-center text-xs text-[var(--muted)]">
        <span className="inline-flex items-center gap-2">
          <Database className="h-3.5 w-3.5" aria-hidden />
          AI Interviewer · Next.js · Gemini · Supabase
        </span>
      </footer>
    </div>
  );
}
