import "server-only";

import { DeepgramAudioService } from "./deepgram-audio-service";
import type { AudioService } from "./audio-service";
import { getDeepgramApiKey, getDeepgramSttModel, getDeepgramTtsModel } from "@/lib/env";

let cached: AudioService | null = null;

export function getAudioService(): AudioService {
  if (!cached) {
    cached = new DeepgramAudioService({
      apiKey: getDeepgramApiKey(),
      sttModel: getDeepgramSttModel(),
      ttsModel: getDeepgramTtsModel(),
    });
  }
  return cached;
}
