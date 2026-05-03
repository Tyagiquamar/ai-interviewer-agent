"use client";

import { useCallback, useSyncExternalStore } from "react";

export const STT_LANG_STORAGE_KEY = "ai-interviewer-stt-lang";

export const STT_LANG_OPTIONS = [
  { value: "en-US", label: "English (US)" },
  { value: "en-IN", label: "English (India)" },
  { value: "en-GB", label: "English (UK)" },
] as const;

export type SttLang = (typeof STT_LANG_OPTIONS)[number]["value"];

export function isSavedSttLang(v: string): v is SttLang {
  return v === "en-US" || v === "en-IN" || v === "en-GB";
}

const STT_LANG_EVENT = "ai-interviewer:stt-lang-changed";

function readSttLang(): SttLang {
  try {
    const raw = localStorage.getItem(STT_LANG_STORAGE_KEY);
    if (raw && isSavedSttLang(raw)) return raw;
  } catch {
    /* ignore */
  }
  return "en-US";
}

function subscribeSttLang(callback: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STT_LANG_STORAGE_KEY || e.key === null) callback();
  };
  const onLocal = () => callback();
  window.addEventListener("storage", onStorage);
  window.addEventListener(STT_LANG_EVENT, onLocal);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(STT_LANG_EVENT, onLocal);
  };
}

function serverSttSnapshot(): SttLang {
  return "en-US";
}

/**
 * Reads/writes recognizer language without localStorage in useEffect setState
 * (satisfies react-hooks/set-state-in-effect and avoids SSR hydration churn).
 */
export function useSttLangPreference(): [SttLang, (v: SttLang) => void] {
  const lang = useSyncExternalStore(subscribeSttLang, readSttLang, serverSttSnapshot);
  const setLang = useCallback((v: SttLang) => {
    try {
      localStorage.setItem(STT_LANG_STORAGE_KEY, v);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(STT_LANG_EVENT));
  }, []);
  return [lang, setLang];
}
