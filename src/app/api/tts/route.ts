import { NextRequest, NextResponse } from "next/server";
import { getAudioService } from "@/lib/audio/get-audio-service";

export const runtime = "nodejs";

const MAX_TEXT = 12_000;

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
    }

    const text =
      body &&
      typeof body === "object" &&
      body !== null &&
      "text" in body &&
      typeof (body as { text: unknown }).text === "string"
        ? (body as { text: string }).text.trim()
        : "";

    if (!text) {
      return NextResponse.json({ error: "Missing non-empty `text` field." }, { status: 400 });
    }
    if (text.length > MAX_TEXT) {
      return NextResponse.json(
        { error: `Text exceeds maximum length (${MAX_TEXT}).` },
        { status: 400 },
      );
    }

    const { audioBuffer, mimeType } = await getAudioService().synthesizeSpeech(text);
    const audioBase64 = Buffer.from(audioBuffer).toString("base64");

    return NextResponse.json({ audioBase64, mimeType });
  } catch (e) {
    console.error("[api/tts]", e);
    const message =
      e instanceof Error ? e.message : typeof e === "string" ? e : "Speech synthesis failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
