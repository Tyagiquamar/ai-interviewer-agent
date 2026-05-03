"use client";

import { ChatBubble } from "@/components/ChatBubble";
import { TypingIndicator } from "@/components/TypingIndicator";
import { TypewriterAssistantBubble } from "@/components/TypewriterAssistantBubble";
import {
  DeepgramVoiceControls,
  type DeepgramVoiceControlsHandle,
} from "@/components/DeepgramVoiceControls";
import type { EvaluationReport } from "@/lib/types";
import { getInterviewerName } from "@/lib/interviewer-persona";
import {
  cancelSpeech,
  playBase64Audio,
} from "@/lib/voice-client";
import { ArrowLeft, Flag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo, type ChangeEvent } from "react";

type ApiMessage = {
  id: string;
  role: string;
  content: string;
  created_at: string;
};

type SessionInfo = {
  id: string;
  status: string;
  evaluation: EvaluationReport | null;
  hasJobDescription?: boolean;
  hasResume?: boolean;
};

const PENDING_USER_PREFIX = "pending-user-";

const STT_LANG_STORAGE_KEY = "ai-interviewer-stt-lang";
const STT_LANG_OPTIONS = [
  { value: "en-US", label: "English (US)" },
  { value: "en-IN", label: "English (India)" },
  { value: "en-GB", label: "English (UK)" },
] as const;

type SttLang = (typeof STT_LANG_OPTIONS)[number]["value"];

function isSavedSttLang(v: string): v is SttLang {
  return v === "en-US" || v === "en-IN" || v === "en-GB";
}

export function InterviewRoom({
  sessionId,
  audioMode = false,
}: {
  sessionId: string;
  audioMode?: boolean;
}) {
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);
  const [messages, setMessages] = useState<ApiMessage[]>([]);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const [awaitingAssistant, setAwaitingAssistant] = useState(false);
  const [animateAssistantId, setAnimateAssistantId] = useState<string | null>(null);
  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  const [recognitionLang, setRecognitionLang] = useState<SttLang>(() => {
    if (typeof window === "undefined") return "en-US";
    try {
      const raw = window.localStorage.getItem(STT_LANG_STORAGE_KEY);
      return raw && isSavedSttLang(raw) ? raw : "en-US";
    } catch {
      return "en-US";
    }
  });
  const animatedIdsRef = useRef(new Set<string>());
  const pendingAutoEndAssistantIdRef = useRef<string | null>(null);
  const autoEndFallbackTimerRef = useRef(0);
  const voiceControlsRef = useRef<DeepgramVoiceControlsHandle | null>(null);
  const endInterviewInFlightRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const onRecognitionLangChange = useCallback((e: ChangeEvent<HTMLSelectElement>) => {
    const v = e.target.value;
    if (!isSavedSttLang(v)) return;
    setRecognitionLang(v);
    try {
      localStorage.setItem(STT_LANG_STORAGE_KEY, v);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshMessages = useCallback(async () => {
    try {
      const res = await fetch(`/api/interview/${sessionId}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.messages)) {
        setMessages(data.messages);
      }
    } catch {
      /* ignore */
    }
  }, [sessionId]);

  const load = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/interview/${sessionId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(typeof data.error === "string" ? data.error : "Failed to load session");
        return;
      }
      setSession(data.session);
      setMessages(data.messages ?? []);
      if (data.session?.status === "completed" && data.session?.evaluation) {
        router.replace(`/report/${sessionId}`);
      }
    } catch {
      setLoadError("Network error while loading.");
    } finally {
      setLoading(false);
    }
  }, [router, sessionId]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  useEffect(() => {
    return () => {
      if (autoEndFallbackTimerRef.current) {
        window.clearTimeout(autoEndFallbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!audioMode) return;
    void navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => stream.getTracks().forEach((t) => t.stop()))
      .catch(() => { });
  }, [audioMode]);

  useLayoutEffect(() => {
    if (loading || audioMode) return;
    const assistants = messages.filter((m) => m.role === "assistant");
    const last = assistants[assistants.length - 1];
    if (!last) return;
    if (animatedIdsRef.current.has(last.id)) return;
    setAnimateAssistantId((prev) => (prev === last.id ? prev : last.id));
  }, [messages, loading, audioMode]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, awaitingAssistant, sending, scrollToBottom]);

  /** Always request final evaluation — server skips mandatory-coverage gate (`force: true`). */
  const endInterview = useCallback(async () => {
    if (endInterviewInFlightRef.current) return;
    endInterviewInFlightRef.current = true;
    setEndError(null);
    setEnding(true);
    const END_TIMEOUT_MS = 120_000;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), END_TIMEOUT_MS);
    try {
      const res = await fetch("/api/interview/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, force: true }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const base =
          typeof data.error === "string" ? data.error : "Could not complete interview";
        setEndError(base);
        return;
      }
      // Full navigation: more reliable than client router alone (avoids “Finishing…” with no move).
      const reportUrl = `/report/${sessionId}`;
      window.location.assign(reportUrl);
    } catch (e) {
      window.clearTimeout(timeoutId);
      if (e instanceof DOMException && e.name === "AbortError") {
        setEndError(
          "Report generation timed out (2 min). The server may still be working—check the report link in a new tab or try End again.",
        );
      } else {
        setEndError("Network error.");
      }
    } finally {
      endInterviewInFlightRef.current = false;
      setEnding(false);
    }
  }, [sessionId]);

  useEffect(() => {
    return () => {
      cancelSpeech();
    };
  }, []);

  const handleAssistantAnimationComplete = useCallback(
    (id: string) => {
      animatedIdsRef.current.add(id);
      setAnimateAssistantId((cur) => (cur === id ? null : cur));
      if (pendingAutoEndAssistantIdRef.current !== id) return;
      pendingAutoEndAssistantIdRef.current = null;
      if (autoEndFallbackTimerRef.current) {
        window.clearTimeout(autoEndFallbackTimerRef.current);
        autoEndFallbackTimerRef.current = 0;
      }
      void endInterview();
    },
    [endInterview],
  );

  const speakAssistantReply = useCallback(
    async (raw: string, onAudioReady?: () => Promise<void> | void) => {
      const cleaned = raw.replace(/\[\[INTERVIEW_END\]\]/g, "").trim();
      if (!cleaned) return;
      setTtsSpeaking(true);
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleaned }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof data.error === "string" ? data.error : "TTS request failed.");
        }
        if (typeof data.audioBase64 !== "string") {
          throw new Error("Invalid TTS response.");
        }
        await playBase64Audio(
          data.audioBase64,
          typeof data.mimeType === "string" ? data.mimeType : "audio/mpeg",
          onAudioReady,
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Voice playback failed.";
        setSendError(`Voice: ${msg}`);
      } finally {
        setTtsSpeaking(false);
      }
    },
    [],
  );

  const submitUserText = useCallback(
    async (text: string, restoreTypingOnError?: string) => {
      const t = text.trim();
      if (!t || sending) return;
      voiceControlsRef.current?.abortListening();
      cancelSpeech();
      pendingAutoEndAssistantIdRef.current = null;
      if (autoEndFallbackTimerRef.current) {
        window.clearTimeout(autoEndFallbackTimerRef.current);
        autoEndFallbackTimerRef.current = 0;
      }
      setSendError(null);
      setSending(true);
      const optimistic: ApiMessage = {
        id: `${PENDING_USER_PREFIX}${Date.now()}`,
        role: "user",
        content: t,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimistic]);
      setAwaitingAssistant(true);

      let shouldAutoListenAfterTts = false;

      try {
        const res = await fetch("/api/interview/message", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, content: t }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setMessages((prev) => prev.filter((m) => !m.id.startsWith(PENDING_USER_PREFIX)));
          if (restoreTypingOnError != null) setInput(restoreTypingOnError);
          setSendError(typeof data.error === "string" ? data.error : "Send failed");
          return;
        }
        const assistantRow = data.message as { id?: string; content?: string } | undefined;
        const assistantId = assistantRow?.id;
        const assistantContent = assistantRow?.content?.trim() ?? "";

        if (audioMode && assistantContent) {
          setAwaitingAssistant(false);
          setSending(false);
          if (assistantId) setAnimateAssistantId(assistantId);
          await speakAssistantReply(assistantContent, refreshMessages);
        } else {
          await refreshMessages();
        }

        if (data.autoEndInterview === true && assistantId) {
          if (audioMode) {
            void endInterview();
          } else {
            pendingAutoEndAssistantIdRef.current = assistantId;
            autoEndFallbackTimerRef.current = window.setTimeout(() => {
              autoEndFallbackTimerRef.current = 0;
              if (pendingAutoEndAssistantIdRef.current === assistantId) {
                pendingAutoEndAssistantIdRef.current = null;
                void endInterview();
              }
            }, 10_000);
          }
        } else if (audioMode && assistantContent) {
          shouldAutoListenAfterTts = true;
        }
      } catch {
        setMessages((prev) => prev.filter((m) => !m.id.startsWith(PENDING_USER_PREFIX)));
        if (restoreTypingOnError != null) setInput(restoreTypingOnError);
        setSendError("Network error.");
      } finally {
        setAwaitingAssistant(false);
        setSending(false);
        if (shouldAutoListenAfterTts) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => voiceControlsRef.current?.startAfterInterviewer());
          });
        }
      }
    },
    [audioMode, endInterview, refreshMessages, sending, sessionId, speakAssistantReply],
  );

  async function sendMessage() {
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    await submitUserText(text, text);
  }

  const onVoiceFinal = useCallback(
    (transcript: string) => {
      void submitUserText(transcript);
    },
    [submitUserText],
  );

  const playIntroductionAloud = useCallback(async () => {
    const first = messages.find((m) => m.role === "assistant");
    if (!first?.content?.trim()) return;
    await speakAssistantReply(first.content);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => voiceControlsRef.current?.startAfterInterviewer());
    });
  }, [messages, speakAssistantReply]);

  const replayLastInterviewerAloud = useCallback(async () => {
    const assistants = messages.filter((m) => m.role === "assistant");
    const last = assistants[assistants.length - 1];
    if (!last?.content?.trim()) return;
    await speakAssistantReply(last.content);
  }, [messages, speakAssistantReply]);

  const hasAssistantMessage = useMemo(
    () => messages.some((m) => m.role === "assistant"),
    [messages],
  );

  const userMessageCount = useMemo(
    () => messages.filter((m) => m.role === "user").length,
    [messages],
  );

  /** Browsers block TTS until a user gesture; auto-play on load never works reliably. */
  const [introGateCompleted, setIntroGateCompleted] = useState(false);

  const showAudioIntroGate =
    audioMode &&
    !loading &&
    hasAssistantMessage &&
    userMessageCount === 0 &&
    !introGateCompleted;

  /** Help / instructions slide-over (audio mode) — conversation stays full-page. */
  const [audioHelpOpen, setAudioHelpOpen] = useState(false);

  useEffect(() => {
    if (!audioHelpOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAudioHelpOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [audioHelpOpen]);

  const startAudioWithIntroduction = useCallback(async () => {
    setIntroGateCompleted(true);
    await playIntroductionAloud();
  }, [playIntroductionAloud]);

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl flex-1 flex-col items-center justify-center px-4 py-24">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-t-[var(--accent)]" />
        <p className="mt-4 text-sm text-[var(--muted)]">Loading your session…</p>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="mx-auto max-w-lg flex-1 px-4 py-24 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Session unavailable</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{loadError ?? "Unknown error"}</p>
        <Link
          href="/"
          className="mt-6 inline-block text-sm font-medium text-[var(--accent)] hover:underline"
        >
          Back to home
        </Link>
      </div>
    );
  }

  const visible = messages.filter((m) => m.role === "user" || m.role === "assistant");

  return (
    <div className="relative flex min-h-[100dvh] flex-1 flex-col">
      {showAudioIntroGate ? (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audio-intro-gate-title"
        >
          <div className="max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xl">
            <h2
              id="audio-intro-gate-title"
              className="text-lg font-semibold text-slate-900"
            >
              Hear the interviewer&apos;s introduction
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
              Your browser only allows spoken audio after you tap once. This plays the greeting
              aloud, then turns on the microphone so you can answer.
            </p>
            <button
              type="button"
              onClick={() => void startAudioWithIntroduction()}
              disabled={ttsSpeaking || sending}
              className="mt-5 w-full rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {ttsSpeaking ? "Playing…" : "Play introduction & start"}
            </button>
            <p className="mt-3 text-center text-xs text-[var(--muted)]">
              You can replay the introduction anytime from{" "}
              <strong className="font-medium text-slate-600">Help &amp; typing</strong>.
            </p>
          </div>
        </div>
      ) : null}
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
              Session
              {audioMode ? (
                <span className="ml-2 inline-flex items-center rounded-full bg-violet-100 px-2 py-0.5 font-sans text-[10px] font-semibold normal-case text-violet-900">
                  Deepgram voice
                </span>
              ) : null}
            </p>
            <p className="truncate font-mono text-xs text-slate-600">{sessionId}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--muted)] hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back
            </Link>
            <button
              type="button"
              onClick={() => void endInterview()}
              disabled={ending || session.status !== "active"}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Flag className="h-4 w-4" aria-hidden />
              {ending ? "Finishing…" : "End interview"}
            </button>
          </div>
        </div>
        {session.hasJobDescription || session.hasResume ? (
          <p className="mx-auto max-w-3xl px-4 pb-2 text-xs text-[var(--muted)] sm:px-6">
            This session uses your
            {session.hasJobDescription && session.hasResume
              ? " job description and resume"
              : session.hasJobDescription
                ? " job description"
                : " resume"}{" "}
            for grounded, multi-step follow-ups—answer with specifics when you can.
          </p>
        ) : null}
        {ending ? (
          <p className="mx-auto max-w-3xl px-4 pb-2 text-xs text-[var(--muted)] sm:px-6">
            Generating your report with the AI evaluator — often 30–90 seconds. Keep this tab open.
          </p>
        ) : null}
        {endError ? (
          <p className="mx-auto max-w-3xl px-4 pb-2 text-sm text-red-600 sm:px-6" role="alert">
            {endError}
          </p>
        ) : null}
      </header>

      <main
        className={`mx-auto flex w-full max-w-3xl flex-1 min-h-0 flex-col overflow-y-auto px-4 pt-6 sm:px-6 ${audioMode
            ? "pb-[calc(15rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(14rem+env(safe-area-inset-bottom,0px))]"
            : "pb-28"
          }`}
      >
        {visible.length === 0 ? (
          <p className="text-center text-sm text-[var(--muted)]">No messages yet.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {visible.map((m) => {
              if (m.role === "user") {
                return <ChatBubble key={m.id} role="user" content={m.content} />;
              }
              if (m.role === "assistant") {
                return (
                  <TypewriterAssistantBubble
                    key={m.id}
                    messageId={m.id}
                    content={m.content}
                    interviewerName={getInterviewerName()}
                    animate={m.id === animateAssistantId}
                    onAnimationComplete={() => handleAssistantAnimationComplete(m.id)}
                    onProgress={scrollToBottom}
                  />
                );
              }
              return null;
            })}
            {awaitingAssistant ? <TypingIndicator /> : null}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {audioMode && audioHelpOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default bg-slate-900/35 backdrop-blur-[1px]"
            aria-label="Close help panel"
            onClick={() => setAudioHelpOpen(false)}
          />
          <div
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border-t border-[var(--border)] bg-[var(--card)] shadow-[0_-8px_40px_rgba(0,0,0,0.12)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="audio-help-title"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
              <h2 id="audio-help-title" className="text-sm font-semibold text-slate-900">
                Deepgram voice - help &amp; typing
              </h2>
              <button
                type="button"
                onClick={() => setAudioHelpOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--accent)] hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              <div className="mx-auto flex max-w-3xl flex-col gap-4">
                <p className="text-xs leading-relaxed rounded-lg border border-amber-100 bg-amber-50/90 px-3 py-2 text-amber-950/90">
                  <strong className="font-medium">Deepgram:</strong> Speech is sent to Deepgram for
                  transcription; interviewer replies use Aura TTS. You can still type answers below
                  if you prefer.
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label htmlFor="stt-lang-panel" className="shrink-0 font-medium text-slate-700">
                    Recognizer language
                  </label>
                  <select
                    id="stt-lang-panel"
                    value={recognitionLang}
                    onChange={onRecognitionLangChange}
                    disabled={sending || session.status !== "active"}
                    className="rounded-lg border border-[var(--border)] bg-white px-2 py-1.5 text-slate-800 disabled:opacity-60"
                  >
                    {STT_LANG_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-[var(--muted)]">
                    Next mic session. Try India if you speak Indian English.
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  <strong className="font-medium text-slate-700">Flow:</strong> allow the mic when
                  asked. The first screen lets you play the introduction (browser audio unlock). After
                  each question, recording usually starts automatically. Speak at length; tap{" "}
                  <strong>Stop</strong> on the main bar when done, or stay quiet ~15s. The mic may
                  restart once or twice on long answers — your transcript still appends.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void playIntroductionAloud()}
                    disabled={
                      !hasAssistantMessage || ttsSpeaking || sending || session.status !== "active"
                    }
                    className="rounded-lg border border-[var(--border)] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Play introduction
                  </button>
                  <button
                    type="button"
                    onClick={() => void replayLastInterviewerAloud()}
                    disabled={
                      !hasAssistantMessage || ttsSpeaking || sending || session.status !== "active"
                    }
                    className="rounded-lg border border-[var(--border)] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Replay last question
                  </button>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-slate-50/80 px-4 py-3">
                  <p className="text-sm font-medium text-slate-700">Prefer to type</p>
                  <div className="mt-3 flex gap-2">
                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void sendMessage();
                        }
                      }}
                      placeholder="Type or paste your answer…"
                      rows={4}
                      disabled={sending || session.status !== "active"}
                      className="min-h-[5rem] flex-1 resize-y rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm outline-none ring-[var(--accent)] focus:ring-2 disabled:bg-slate-50"
                    />
                    <button
                      type="button"
                      onClick={() => void sendMessage()}
                      disabled={sending || !input.trim() || session.status !== "active"}
                      className="self-end rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sending ? "…" : "Send"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}

      {audioMode ? (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-3xl flex-col gap-2 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] sm:px-4">
            {sendError ? (
              <p className="text-sm text-red-600" role="alert">
                {sendError}
              </p>
            ) : null}
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={() => setAudioHelpOpen(true)}
                disabled={session.status !== "active"}
                aria-expanded={audioHelpOpen}
                className="shrink-0 self-center rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-center text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-50 sm:px-4 sm:text-sm"
              >
                Help
                <span className="hidden sm:inline"> &amp; typing</span>
              </button>
              <div className="min-w-0 flex-1">
                <DeepgramVoiceControls
                  ref={voiceControlsRef}
                  disabled={sending || ending || session.status !== "active"}
                  ttsSpeaking={ttsSpeaking}
                  recognitionLang={recognitionLang}
                  variant="compact"
                  onFinalTranscript={onVoiceFinal}
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="fixed bottom-0 left-0 right-0 border-t border-[var(--border)] bg-[var(--card)] p-4 sm:p-6">
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            {sendError ? (
              <p className="text-sm text-red-600" role="alert">
                {sendError}
              </p>
            ) : null}
            <div className="flex gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Type your answer…"
                rows={2}
                disabled={sending || session.status !== "active"}
                className="min-h-[3rem] flex-1 resize-none rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm outline-none ring-[var(--accent)] focus:ring-2 disabled:bg-slate-50"
              />
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={sending || !input.trim() || session.status !== "active"}
                className="self-end rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? "…" : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
