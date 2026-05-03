/** Browser-only audio playback helpers for Deepgram TTS responses. */

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAudioResolve: (() => void) | null = null;

function cleanupActiveAudio() {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = "";
    } catch {
      /* ignore */
    }
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      /* ignore */
    }
  }
  activeAudio = null;
  activeAudioUrl = null;
}

export function cancelAudioPlayback(): void {
  const resolve = activeAudioResolve;
  activeAudioResolve = null;
  cleanupActiveAudio();
  resolve?.();
}

export function cancelSpeech(): void {
  if (typeof window === "undefined") return;
  cancelAudioPlayback();
}

/** Play MP3 (or other) audio returned from `/api/tts` as base64. */
export function playBase64Audio(
  base64: string,
  mimeType: string,
  onReadyToPlay?: () => Promise<void> | void,
): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();

  return new Promise((resolve) => {
    cancelAudioPlayback();
    activeAudioResolve = resolve;
    const finish = () => {
      if (activeAudioResolve === resolve) {
        activeAudioResolve = null;
      }
      cleanupActiveAudio();
      resolve();
    };

    try {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mimeType || "audio/mpeg" });
      activeAudioUrl = URL.createObjectURL(blob);
      const audio = new Audio(activeAudioUrl);
      activeAudio = audio;
      let started = false;
      const startPlayback = () => {
        if (started) return;
        started = true;
        void Promise.resolve(onReadyToPlay?.())
          .catch(() => {})
          .finally(() => {
            void audio.play().catch(() => finish());
          });
      };
      audio.onended = () => finish();
      audio.onerror = () => finish();
      audio.oncanplaythrough = startPlayback;
      audio.onloadeddata = startPlayback;
      audio.load();
      window.setTimeout(startPlayback, 900);
    } catch {
      finish();
    }
  });
}
