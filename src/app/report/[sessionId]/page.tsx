"use client";

import { ReportView } from "@/components/ReportView";
import type { EvaluationReport } from "@/lib/types";
import { ArrowLeft, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function ReportPage() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const [evaluation, setEvaluation] = useState<EvaluationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/interview/${sessionId}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) {
            setError(typeof data.error === "string" ? data.error : "Failed to load report");
          }
          return;
        }
        const ev = data.session?.evaluation as EvaluationReport | null;
        if (!ev) {
          if (!cancelled) {
            setError(
              'No evaluation found yet. Return to the interview and use "End interview".',
            );
          }
          return;
        }
        if (!cancelled) setEvaluation(ev);
      } catch {
        if (!cancelled) setError("Network error.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (!sessionId) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <p className="text-sm text-[var(--muted)]">Invalid report link.</p>
        <Link href="/" className="mt-4 inline-block text-[var(--accent)] hover:underline">
          Home
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 py-24">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-t-[var(--accent)]" />
        <p className="mt-4 text-sm text-[var(--muted)]">Loading evaluation...</p>
      </div>
    );
  }

  if (error || !evaluation) {
    return (
      <div className="mx-auto max-w-lg flex-1 px-4 py-24 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Report unavailable</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link
            href={`/interview/${sessionId}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to interview
          </Link>
          <Link
            href="/"
            className="text-sm font-medium text-slate-600 underline-offset-4 hover:underline"
          >
            Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full flex-1">
      <header className="border-b border-[var(--border)] bg-[var(--card)]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Interview evaluation</h1>
            <p className="mt-1 font-mono text-xs text-[var(--muted)]">{sessionId}</p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" aria-hidden />
            New interview
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <ReportView evaluation={evaluation} />
      </main>
    </div>
  );
}
