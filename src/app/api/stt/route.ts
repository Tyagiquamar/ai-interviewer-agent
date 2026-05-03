import { NextRequest, NextResponse } from "next/server";
import { getAudioService } from "@/lib/audio/get-audio-service";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const lang = req.nextUrl.searchParams.get("language")?.trim() || undefined;
    const ct = req.headers.get("content-type") || "";

    let buffer: Buffer;
    let mime: string | undefined;

    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("audio") ?? form.get("file");
      if (!(file instanceof Blob)) {
        return NextResponse.json(
          { error: "Expected multipart field `audio` or `file` containing recorded audio." },
          { status: 400 },
        );
      }
      mime = file.type || undefined;
      buffer = Buffer.from(await file.arrayBuffer());
    } else {
      buffer = Buffer.from(await req.arrayBuffer());
      const m = ct.match(/^(audio\/[^;,\s]+)/i);
      mime = m?.[1];
    }

    if (buffer.length === 0) {
      return NextResponse.json({ error: "Empty audio payload." }, { status: 400 });
    }

    const { transcript } = await getAudioService().transcribeBuffer(buffer, {
      mimeType: mime,
      language: lang,
    });

    return NextResponse.json({ transcript });
  } catch (e) {
    console.error("[api/stt]", e);
    const message =
      e instanceof Error ? e.message : typeof e === "string" ? e : "Transcription failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
