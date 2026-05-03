/**
 * Pluggable speech I/O — swap implementations (Deepgram today, another vendor later).
 */

export type TranscribeInputMeta = {
  mimeType?: string;
  language?: string;
};

export type TranscribeResult = {
  transcript: string;
};

export type SynthesizeResult = {
  audioBuffer: ArrayBuffer;
  mimeType: string;
};

export interface AudioService {
  transcribeBuffer(
    audio: Buffer,
    meta?: TranscribeInputMeta,
  ): Promise<TranscribeResult>;

  synthesizeSpeech(text: string): Promise<SynthesizeResult>;
}
