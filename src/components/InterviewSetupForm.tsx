"use client";

import {
  MAX_JOB_DESCRIPTION_CHARS,
  MAX_RESUME_CHARS,
} from "@/lib/interview-materials";
import { getInterviewerName } from "@/lib/interviewer-persona";
import { FileText, Mic, Play, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export function InterviewSetupForm() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [candidateFirstName, setCandidateFirstName] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const nameOk = /\.(txt|pdf)$/i.test(file.name);
    const typeOk = [
      "text/plain",
      "application/pdf",
      "",
      "application/octet-stream",
    ].includes(file.type);
    if (!nameOk && !typeOk) {
      setError("Upload a PDF or plain .txt resume, or paste resume text manually.");
      e.target.value = "";
      return;
    }

    setError(null);
    setUploadingResume(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/resume/parse", {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Could not read resume file.");
        return;
      }
      const text = typeof data.text === "string" ? data.text.trim() : "";
      if (!text) {
        setError("Could not extract readable resume text from this file.");
        return;
      }
      setResumeText((prev) => {
        const merged = prev.trim() ? `${prev.trim()}\n\n${text}` : text;
        return merged.slice(0, MAX_RESUME_CHARS);
      });
    } catch {
      setError("Resume upload failed. Try another PDF, upload .txt, or paste text manually.");
    } finally {
      setUploadingResume(false);
      e.target.value = "";
    }
  }

  async function onStart(audioInterview: boolean) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/interview/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateFirstName: candidateFirstName.trim() || undefined,
          jobDescription:
            jobDescription.trim().slice(0, MAX_JOB_DESCRIPTION_CHARS) || undefined,
          resumeText: resumeText.trim().slice(0, MAX_RESUME_CHARS) || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const main =
          typeof data.error === "string" ? data.error : "Could not start interview";
        const details = typeof data.details === "string" ? data.details : "";
        setError(details ? `${main}\n\n${details}` : main);
        return;
      }
      const sessionId = data.sessionId as string | undefined;
      if (!sessionId) {
        setError("Invalid server response");
        return;
      }
      const qs = audioInterview ? "?voice=deepgram" : "";
      router.push(`/interview/${sessionId}${qs}`);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-8 space-y-6 rounded-2xl border border-[var(--border)] bg-slate-50 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--accent)] shadow-sm ring-1 ring-[var(--border)]">
          <FileText className="h-5 w-5" aria-hidden />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Job description & resume (recommended)
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            The first message is a short scripted hello from{" "}
            <span className="font-medium text-slate-700">{getInterviewerName()}</span> (no AI);
            after that, questions are generated using your introduction and your JD/resume when
            provided.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium text-slate-800" htmlFor="firstName">
          First name <span className="font-normal text-[var(--muted)]">(optional)</span>
        </label>
        <input
          id="firstName"
          type="text"
          autoComplete="given-name"
          value={candidateFirstName}
          onChange={(e) => setCandidateFirstName(e.target.value.slice(0, 80))}
          placeholder='e.g. Mohd - used only in the opening "Hi ..." line'
          className="w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-slate-800 outline-none ring-[var(--accent)] focus:ring-2"
        />
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium text-slate-800" htmlFor="jd">
          Job description
        </label>
        <textarea
          id="jd"
          value={jobDescription}
          onChange={(e) =>
            setJobDescription(e.target.value.slice(0, MAX_JOB_DESCRIPTION_CHARS))
          }
          placeholder="Paste the full job posting or key requirements..."
          rows={6}
          className="w-full resize-y rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-slate-800 outline-none ring-[var(--accent)] focus:ring-2"
        />
        <p className="text-xs text-[var(--muted)]">
          {jobDescription.length.toLocaleString()} / {MAX_JOB_DESCRIPTION_CHARS.toLocaleString()}{" "}
          characters
        </p>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium text-slate-800" htmlFor="resume">
          Resume (text)
        </label>
        <textarea
          id="resume"
          value={resumeText}
          onChange={(e) =>
            setResumeText(e.target.value.slice(0, MAX_RESUME_CHARS))
          }
          placeholder="Paste resume text here..."
          rows={8}
          className="w-full resize-y rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-slate-800 outline-none ring-[var(--accent)] focus:ring-2"
        />
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              className="hidden"
              onChange={(e) => void onFileChange(e)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploadingResume}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-4 w-4" aria-hidden />
              {uploadingResume ? "Reading resume..." : "Upload PDF or .txt"}
            </button>
            <span className="text-xs text-[var(--muted)]">
              {resumeText.length.toLocaleString()} / {MAX_RESUME_CHARS.toLocaleString()}{" "}
              characters. DOC/DOCX: paste text manually.
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => void onStart(false)}
            disabled={loading}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-8 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Play className="h-4 w-4" aria-hidden />
            {loading ? "Starting..." : "Start interview"}
          </button>
          <button
            type="button"
            onClick={() => void onStart(true)}
            disabled={loading}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-slate-900 bg-white px-8 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Mic className="h-4 w-4" aria-hidden />
            {loading ? "Starting..." : "Start voice interview"}
          </button>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Voice mode records each answer, transcribes it with Deepgram, and speaks interviewer
          replies using Deepgram Aura TTS. Typed chat remains available during the interview.
        </p>
      </div>

      {error ? (
        <p className="whitespace-pre-wrap text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
