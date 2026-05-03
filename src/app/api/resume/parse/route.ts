import { MAX_RESUME_CHARS } from "@/lib/interview-materials";
import { NextResponse } from "next/server";
import { PDFParse } from "pdf-parse";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

function cleanExtractedText(text: string): string {
  return text
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_RESUME_CHARS);
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload body" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Resume file is required" }, { status: 400 });
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "Resume file is too large. Upload a PDF or text file under 6 MB." },
      { status: 413 },
    );
  }

  const name = file.name || "resume";
  const lower = name.toLowerCase();
  const isPdf = file.type === "application/pdf" || lower.endsWith(".pdf");
  const isText =
    file.type === "text/plain" ||
    file.type === "" ||
    file.type === "application/octet-stream" ||
    lower.endsWith(".txt");

  try {
    if (isPdf) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parser = new PDFParse({ data: bytes });
      try {
        const result = await parser.getText();
        const text = cleanExtractedText(result.text);
        if (!text) {
          return NextResponse.json(
            {
              error:
                "No selectable text was found in this PDF. If it is scanned, paste the resume text manually.",
            },
            { status: 422 },
          );
        }
        return NextResponse.json({ text, fileName: name, source: "pdf" });
      } finally {
        await parser.destroy().catch(() => {});
      }
    }

    if (isText) {
      const text = cleanExtractedText(await file.text());
      if (!text) {
        return NextResponse.json(
          { error: "The uploaded text file did not contain readable resume text." },
          { status: 422 },
        );
      }
      return NextResponse.json({ text, fileName: name, source: "text" });
    }

    return NextResponse.json(
      { error: "Unsupported file type. Upload a PDF or plain .txt resume." },
      { status: 415 },
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      {
        error:
          "Could not extract text from this resume. Try another PDF, upload .txt, or paste the text manually.",
      },
      { status: 500 },
    );
  }
}
