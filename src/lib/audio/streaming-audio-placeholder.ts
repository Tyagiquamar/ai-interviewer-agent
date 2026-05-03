/**
 * Reserved for future real-time streaming, for example LiveKit + Deepgram live.
 * The current voice pipeline uses batch REST through AudioService.
 */

export type StreamingAudioConnectOptions = {
  /** Placeholder - model/session ids TBD. */
  metadata?: Record<string, string>;
};

export class StreamingAudioSessionPlaceholder {
  connect(): Promise<void> {
    return Promise.reject(
      new Error("Streaming audio is not wired up yet - use REST /api/stt and /api/tts."),
    );
  }
}
