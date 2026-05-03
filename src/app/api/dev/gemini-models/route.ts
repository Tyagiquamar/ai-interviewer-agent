import { NextResponse } from "next/server";
import { getGeminiApiKey } from "@/lib/env";

type ListModelsResponse = {
  models?: Array<{
    name: string;
    displayName?: string;
    supportedGenerationMethods?: string[];
  }>;
  error?: { message?: string; code?: number };
};

/**
 * DEV ONLY: lists Gemini models your GEMINI_API_KEY can call (via REST).
 * Open http://localhost:3000/api/dev/gemini-models when running `npm run dev`.
 * The API key does not imply a single “correct” model — pick one name for GEMINI_MODEL.
 */
export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let apiKey: string;
  try {
    apiKey = getGeminiApiKey();
  } catch {
    return NextResponse.json(
      { error: "Set GEMINI_API_KEY in .env.local" },
      { status: 500 },
    );
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  const data = (await res.json()) as ListModelsResponse;

  if (!res.ok) {
    return NextResponse.json(
      {
        error: "Google API did not return models",
        status: res.status,
        details: data?.error ?? data,
      },
      { status: 502 },
    );
  }

  const models = (data.models ?? [])
    .filter((m) =>
      (m.supportedGenerationMethods ?? []).some(
        (x) => x.toLowerCase() === "generatecontent",
      ),
    )
    .filter((m) => /gemini/i.test(m.name))
    .map((m) => ({
      /** Use this value in GEMINI_MODEL */
      modelId: m.name.replace(/^models\//, ""),
      displayName: m.displayName ?? m.name,
    }))
    .sort((a, b) => a.modelId.localeCompare(b.modelId));

  return NextResponse.json({
    currentDefaultInApp: "gemini-2.5-flash (override with GEMINI_MODEL)",
    modelsForGenerateContent: models,
    hint: "Set GEMINI_MODEL=<modelId> in .env then restart npm run dev",
  });
}
