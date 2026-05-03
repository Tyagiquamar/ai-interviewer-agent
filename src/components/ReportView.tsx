"use client";

import type { EvaluationReport } from "@/lib/types";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  MessageSquareText,
  Search,
  ShieldCheck,
  Target,
  ThumbsUp,
  Users,
} from "lucide-react";

function badgeStyles(rec: EvaluationReport["hiringRecommendation"]) {
  switch (rec) {
    case "Yes":
      return "bg-emerald-100 text-emerald-900 border-emerald-200";
    case "No":
      return "bg-red-100 text-red-900 border-red-200";
    default:
      return "bg-amber-100 text-amber-900 border-amber-200";
  }
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof BarChart3;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-muted)] text-[var(--accent)]">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function BulletList({ items, fallback }: { items: string[]; fallback: string }) {
  const list = items.length ? items : [fallback];
  return (
    <ul className="mt-4 space-y-2 text-sm leading-relaxed text-slate-700">
      {list.map((item) => (
        <li key={item} className="flex gap-2">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function ReportView({ evaluation }: { evaluation: EvaluationReport }) {
  const scorePct = Math.min(100, Math.max(0, (evaluation.overallScore / 10) * 100));
  const circumference = 2 * Math.PI * 42;
  const strokeDashoffset = circumference - (scorePct / 100) * circumference;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
        <div className="grid gap-6 p-6 md:grid-cols-[12rem_minmax(0,1fr)] md:items-center">
          <div className="relative mx-auto h-40 w-40">
            <svg className="h-40 w-40 -rotate-90" viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="42" fill="none" stroke="#e2e8f0" strokeWidth="10" />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="var(--accent)"
                strokeLinecap="round"
                strokeWidth="10"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-4xl font-semibold tracking-tight text-slate-950">
                {evaluation.overallScore}
              </p>
              <p className="text-xs font-medium text-[var(--muted)]">out of 10</p>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex rounded-full border px-4 py-1.5 text-sm font-semibold ${badgeStyles(
                  evaluation.hiringRecommendation,
                )}`}
              >
                Recommendation: {evaluation.hiringRecommendation}
              </span>
              <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
                Confidence: {Math.round(evaluation.confidenceScore * 100)}%
              </span>
            </div>
            <h2 className="mt-4 text-2xl font-semibold tracking-tight text-slate-950">
              Interview evaluation
            </h2>
            <div className="mt-3 text-2xl font-bold text-slate-900">
              {evaluation.overallScore} / 10
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {evaluation.performanceSummary}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Strengths" icon={ThumbsUp}>
          <BulletList items={evaluation.strengths} fallback="No clear strengths identified." />
        </Section>
        <Section title="Weaknesses" icon={AlertTriangle}>
          <BulletList items={evaluation.weaknesses} fallback="No clear weaknesses identified." />
        </Section>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Technical assessment" icon={BarChart3}>
          <p className="mt-4 text-sm leading-relaxed text-slate-700">
            {evaluation.technicalAssessment}
          </p>
        </Section>
        <Section title="Communication assessment" icon={MessageSquareText}>
          <p className="mt-4 text-sm leading-relaxed text-slate-700">
            {evaluation.communicationAssessment}
          </p>
        </Section>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Cultural fit" icon={Users}>
          <p className="mt-4 text-sm leading-relaxed text-slate-700">{evaluation.culturalFit}</p>
        </Section>
        <Section title="Sentiment" icon={ShieldCheck}>
          <p className="mt-4 text-sm leading-relaxed text-slate-700">
            {evaluation.sentimentAnalysis}
          </p>
        </Section>
      </div>

      <Section title="Detailed reasoning" icon={Search}>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
          {evaluation.detailedReasoning}
        </p>
      </Section>

      <Section title="Why this score?" icon={BarChart3}>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
          {evaluation.scoreJustification}
        </p>
      </Section>

      <Section title="Consistency Analysis" icon={ShieldCheck}>
        <BulletList
          items={evaluation.consistencyAnalysis}
          fallback="No consistency analysis was provided."
        />
      </Section>

      <Section title="Evidence from Interview" icon={MessageSquareText}>
        <ul className="mt-5 space-y-4 text-sm leading-relaxed text-slate-700">
          {evaluation.evidenceQuotes.map((e, i) => (
            <li
              key={`${e.claim}-${i}`}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <strong className="block text-sm font-semibold text-slate-900">
                {e.claim}
              </strong>
              <span className="mt-2 block italic text-slate-800">
                &quot;{e.quote}&quot;
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-6 md:grid-cols-3">
        <Section title="Risk flags" icon={AlertTriangle}>
          <BulletList items={evaluation.riskFlags} fallback="No major risk flags identified." />
        </Section>
        <Section title="Missing evidence" icon={CheckCircle2}>
          <BulletList
            items={evaluation.missingEvidence}
            fallback="No critical missing evidence."
          />
        </Section>
        <Section title="Next round focus" icon={Target}>
          <BulletList
            items={evaluation.nextRoundFocus}
            fallback="No specific follow-up recommended."
          />
        </Section>
      </div>
    </div>
  );
}
