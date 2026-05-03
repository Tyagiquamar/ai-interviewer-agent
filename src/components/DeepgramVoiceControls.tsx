"use client";

import { cancelSpeech } from "@/lib/voice-client";
import { Mic, Square } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

export type DeepgramVoiceControlsHandle = {
  startAfterInterviewer: () => void;
  abortListening: () => void;
};

type Props = {
  disabled: boolean;
  ttsSpeaking: boolean;
  onFinalTranscript: (text: string) => void;
  /** Passed to `/api/stt` as `language` when supported. */
  recognitionLang?: string;
  variant?: "default" | "compact";
};

const NO_SPEECH_TIMEOUT_MS = 10_000;
const AUTO_STOP_AFTER_SILENCE_MS = 1_600;
const SOUND_THRESHOLD = 0.035;

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return undefined;
}

export const DeepgramVoiceControls = forwardRef<DeepgramVoiceControlsHandle, Props>(
  function DeepgramVoiceControls(
    {
      disabled,
      ttsSpeaking,
      onFinalTranscript,
      recognitionLang = "en-US",
      variant = "default",
    },
    ref,
  ) {
    const compact = variant === "compact";
    const [listening, setListening] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [micError, setMicError] = useState<string | null>(null);

    const recorderRef = useRef<MediaRecorder | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const analyserTimerRef = useRef(0);
    const heardSpeechRef = useRef(false);
    const lastSpeechAtRef = useRef(0);
    const chunksRef = useRef<BlobPart[]>([]);
    const skipFinalizeRef = useRef(false);
    const propsRef = useRef({ disabled, ttsSpeaking, recognitionLang, onFinalTranscript });

    useEffect(() => {
      propsRef.current = { disabled, ttsSpeaking, recognitionLang, onFinalTranscript };
    }, [disabled, onFinalTranscript, recognitionLang, ttsSpeaking]);

    const cleanupStream = useCallback(() => {
      if (analyserTimerRef.current) {
        window.clearInterval(analyserTimerRef.current);
        analyserTimerRef.current = 0;
      }
      const audioContext = audioContextRef.current;
      audioContextRef.current = null;
      void audioContext?.close().catch(() => {});
      const stream = streamRef.current;
      streamRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    }, []);

    const hardReset = useCallback(() => {
      skipFinalizeRef.current = true;
      try {
        recorderRef.current?.stop();
      } catch {
        /* ignore */
      }
      recorderRef.current = null;
      chunksRef.current = [];
      cleanupStream();
      setListening(false);
      setProcessing(false);
      skipFinalizeRef.current = false;
    }, [cleanupStream]);

    useEffect(() => {
      return () => hardReset();
    }, [hardReset]);

    const sendChunksToStt = useCallback(async (blob: Blob) => {
      const { recognitionLang: lang, onFinalTranscript: submit } = propsRef.current;
      setProcessing(true);
      setMicError(null);
      try {
        const fd = new FormData();
        fd.append("audio", blob, "capture.webm");
        const q = lang ? `?language=${encodeURIComponent(lang)}` : "";
        const res = await fetch(`/api/stt${q}`, { method: "POST", body: fd });
        const data = (await res.json().catch(() => ({}))) as {
          transcript?: string;
          error?: string;
        };
        if (!res.ok) {
          setMicError(typeof data.error === "string" ? data.error : "Transcription request failed.");
          return;
        }
        const transcript = typeof data.transcript === "string" ? data.transcript.trim() : "";
        if (!transcript) {
          setMicError("No speech detected - try again a little closer to the mic.");
          return;
        }
        submit(transcript);
      } catch {
        setMicError("Network error while transcribing. Check your connection and try again.");
      } finally {
        setProcessing(false);
        setListening(false);
      }
    }, []);

    const startSilenceDetection = useCallback(
      (stream: MediaStream) => {
        if (typeof AudioContext === "undefined") return;
        const context = new AudioContext();
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        audioContextRef.current = context;

        const data = new Uint8Array(analyser.fftSize);
        const startedAt = Date.now();
        heardSpeechRef.current = false;
        lastSpeechAtRef.current = 0;

        analyserTimerRef.current = window.setInterval(() => {
          analyser.getByteTimeDomainData(data);
          let sumSquares = 0;
          for (let i = 0; i < data.length; i++) {
            const normalized = (data[i] - 128) / 128;
            sumSquares += normalized * normalized;
          }
          const volume = Math.sqrt(sumSquares / data.length);
          const now = Date.now();

          if (volume > SOUND_THRESHOLD) {
            heardSpeechRef.current = true;
            lastSpeechAtRef.current = now;
            return;
          }

          const recorder = recorderRef.current;
          if (!recorder || recorder.state === "inactive") return;

          if (!heardSpeechRef.current && now - startedAt >= NO_SPEECH_TIMEOUT_MS) {
            skipFinalizeRef.current = true;
            setMicError("I could not hear anything. Please tap the mic and speak again.");
            try {
              recorder.stop();
            } catch {
              hardReset();
            }
            return;
          }

          if (
            heardSpeechRef.current &&
            lastSpeechAtRef.current > 0 &&
            now - lastSpeechAtRef.current >= AUTO_STOP_AFTER_SILENCE_MS
          ) {
            try {
              recorder.stop();
            } catch {
              hardReset();
            }
          }
        }, 180);
      },
      [hardReset],
    );

    const startRecording = useCallback(async () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        return;
      }
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setMicError("Microphone capture is not available in this environment.");
        return;
      }
      if (typeof MediaRecorder === "undefined") {
        setMicError("MediaRecorder is not supported in this browser.");
        return;
      }

      setMicError(null);
      cancelSpeech();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        chunksRef.current = [];
        skipFinalizeRef.current = false;
        heardSpeechRef.current = false;
        lastSpeechAtRef.current = 0;
        const mime = pickRecorderMime();
        const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        recorderRef.current = mr;

        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        mr.onerror = () => {
          setMicError("Recording error. Try stopping and starting again.");
          hardReset();
        };

        mr.onstop = () => {
          cleanupStream();
          recorderRef.current = null;
          if (skipFinalizeRef.current) {
            skipFinalizeRef.current = false;
            chunksRef.current = [];
            setListening(false);
            setProcessing(false);
            return;
          }

          const parts = chunksRef.current;
          chunksRef.current = [];
          const blob = new Blob(parts, { type: mr.mimeType || mime || "audio/webm" });
          void sendChunksToStt(blob);
        };

        mr.start();
        startSilenceDetection(stream);
        setListening(true);
      } catch {
        setMicError("Microphone permission denied - allow the mic for this site, then tap record again.");
        cleanupStream();
        setListening(false);
      }
    }, [cleanupStream, hardReset, sendChunksToStt, startSilenceDetection]);

    const stopRecording = useCallback(() => {
      const r = recorderRef.current;
      if (!r || r.state === "inactive") {
        hardReset();
        return;
      }
      try {
        r.stop();
      } catch {
        hardReset();
      }
    }, [hardReset]);

    useImperativeHandle(
      ref,
      () => ({
        startAfterInterviewer: () => {
          if (propsRef.current.disabled || propsRef.current.ttsSpeaking) return;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (propsRef.current.disabled || propsRef.current.ttsSpeaking) return;
              void startRecording();
            });
          });
        },
        abortListening: () => {
          skipFinalizeRef.current = true;
          try {
            recorderRef.current?.stop();
          } catch {
            /* ignore */
          }
          chunksRef.current = [];
          cleanupStream();
          recorderRef.current = null;
          setListening(false);
          setProcessing(false);
          skipFinalizeRef.current = false;
        },
      }),
      [cleanupStream, startRecording],
    );

    const supported =
      typeof window !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== "undefined";

    if (!supported) {
      return (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Voice capture needs a browser with MediaRecorder, such as recent Chrome or Edge. You can
          type your answer below.
        </div>
      );
    }

    const busy = disabled && !listening && !processing;

    return (
      <div className={compact ? "space-y-2" : "space-y-3"}>
        <div
          className={`flex flex-col items-center border border-[var(--border)] bg-gradient-to-b from-slate-50 to-white ${
            compact
              ? "gap-2 rounded-xl px-3 py-3 sm:flex-row sm:justify-center sm:py-3"
              : "gap-4 rounded-2xl px-6 py-8"
          }`}
        >
          {processing ? (
            <p
              className={`text-center font-medium text-slate-600 ${
                compact ? "text-xs sm:text-left" : "text-sm"
              }`}
            >
              Transcribing with Deepgram...
            </p>
          ) : ttsSpeaking ? (
            <p
              className={`text-center font-medium text-[var(--accent)] ${
                compact ? "text-xs sm:text-left" : "text-sm"
              }`}
            >
              Interviewer is speaking. Tap the mic to interrupt.
            </p>
          ) : listening ? (
            <p
              className={`text-center font-medium text-slate-700 ${
                compact ? "text-xs sm:max-w-[14rem] sm:text-left" : "text-sm"
              }`}
            >
              Recording - tap stop when you&apos;re done.
            </p>
          ) : (
            <p
              className={`text-center text-[var(--muted)] ${
                compact ? "hidden text-xs sm:block sm:max-w-[12rem] sm:text-left" : "text-sm"
              }`}
            >
              Tap the mic to record. Audio is sent to Deepgram, then your reply goes to the
              interviewer.
            </p>
          )}

          <button
            type="button"
            onClick={() => (listening ? stopRecording() : void startRecording())}
            disabled={busy || processing}
            className={`flex shrink-0 items-center justify-center rounded-full shadow-lg transition focus:outline-none focus:ring-4 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-50 ${
              listening
                ? "animate-pulse bg-red-600 text-white hover:bg-red-700"
                : "bg-[var(--accent)] text-white hover:bg-blue-800"
            } ${compact ? "h-14 w-14" : "h-20 w-20"}`}
            aria-label={listening ? "Stop recording and transcribe" : "Start recording"}
          >
            {listening ? (
              <Square className={compact ? "h-5 w-5" : "h-7 w-7"} aria-hidden />
            ) : (
              <Mic className={compact ? "h-6 w-6" : "h-8 w-8"} aria-hidden />
            )}
          </button>
        </div>

        {micError ? (
          <p
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            role="alert"
          >
            {micError}
          </p>
        ) : null}
      </div>
    );
  },
);
