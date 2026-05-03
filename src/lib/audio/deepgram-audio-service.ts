import "server-only";

import { DeepgramClient, type ListenV1Response } from "@deepgram/sdk";
import type { AudioService, SynthesizeResult, TranscribeResult } from "./audio-service";

function isFullyTranscribedListenResponse(r: unknown): r is ListenV1Response {
  return (
    typeof r === "object" &&
    r !== null &&
    "results" in r &&
    typeof (r as ListenV1Response).results === "object"
  );
}

function normalizeLanguage(language?: string): string | undefined {
  if (!language) return undefined;
  const lower = language.toLowerCase();
  if (lower.startsWith("en")) return "en";
  return language;
}

export type DeepgramAudioServiceOptions = {
  apiKey: string;
  sttModel?: string;
  ttsModel?: string;
};

export class DeepgramAudioService implements AudioService {
  private readonly client: DeepgramClient;
  private readonly sttModel: string;
  private readonly ttsModel: string;

  constructor(opts: DeepgramAudioServiceOptions) {
    this.client = new DeepgramClient({ apiKey: opts.apiKey });
    this.sttModel = opts.sttModel?.trim() || "nova-3";
    this.ttsModel = opts.ttsModel?.trim() || "aura-2-athena-en";
  }

  async transcribeBuffer(
    audio: Buffer,
    meta?: { mimeType?: string; language?: string },
  ): Promise<TranscribeResult> {
    const language = normalizeLanguage(meta?.language);
    const upload =
      meta?.mimeType && meta.mimeType.length > 0
        ? { data: audio, contentType: meta.mimeType, filename: "capture" }
        : audio;

    const response = await this.client.listen.v1.media.transcribeFile(upload, {
      model: this.sttModel,
      smart_format: true,
      punctuate: true,
      ...(language ? { language } : {}),
    });

    if (!isFullyTranscribedListenResponse(response)) {
      throw new Error("Unexpected async transcription response; only synchronous STT is supported.");
    }

    const transcript =
      response.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? "";

    return { transcript };
  }

  async synthesizeSpeech(text: string): Promise<SynthesizeResult> {
    const binary = await this.client.speak.v1.audio.generate({
      text,
      model: this.ttsModel,
      encoding: "mp3",
    });

    const audioBuffer = await binary.arrayBuffer();
    return { audioBuffer, mimeType: "audio/mpeg" };
  }
}
