/**
 * Gemini / Google AI errors from @google/generative-ai often include status and long messages.
 */
export function geminiHttpStatus(e: unknown): number | undefined {
  if (e && typeof e === "object" && "status" in e) {
    const s = (e as { status: unknown }).status;
    return typeof s === "number" ? s : undefined;
  }
  return undefined;
}

export function isGeminiQuotaOrRateLimit(e: unknown): boolean {
  const st = geminiHttpStatus(e);
  if (st === 429) return true;
  const msg =
    e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
  const lower = msg.toLowerCase();
  return (
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("resource_exhausted")
  );
}

/** Parse "Please retry in 39.62s" from Gemini error text. */
export function parseRetryAfterSeconds(e: unknown): number | undefined {
  const msg = e instanceof Error ? e.message : "";
  const m = msg.match(/retry in ([\d.]+)\s*s/i);
  if (m) {
    const n = Math.ceil(parseFloat(m[1]));
    if (n > 0 && n < 3600) return n;
  }
  return geminiHttpStatus(e) === 429 ? 60 : undefined;
}

/** When Google says "limit: 0" for free_tier, the project usually needs billing/quota. */
export function geminiErrorIndicatesNoAllocatedQuota(e: unknown): boolean {
  const msg =
    e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
  const lower = msg.toLowerCase();
  return (
    lower.includes("limit: 0") &&
    (lower.includes("free_tier") || lower.includes("free tier"))
  );
}

export function geminiFailureMessage(e: unknown): string {
  if (geminiErrorIndicatesNoAllocatedQuota(e)) {
    return (
      "Gemini returned no available quota for this API key (limit: 0 on the free tier). " +
      "Switching GEMINI_MODEL usually does not fix that. Enable billing on the Google Cloud project tied to " +
      "GEMINI_API_KEY, ensure Generative Language API is enabled, and review " +
      "https://ai.google.dev/gemini-api/docs/rate-limits - or use a new GCP project with billing and a new key from Google AI Studio."
    );
  }

  if (isGeminiQuotaOrRateLimit(e)) {
    const wait = parseRetryAfterSeconds(e);
    const suffix =
      wait != null
        ? ` Wait about ${wait}s, then try again. If errors continue, set GEMINI_MODEL to another model (e.g. gemini-2.5-flash or gemini-1.5-flash) or enable billing in Google AI Studio.`
        : " Wait a minute and try again, or set GEMINI_MODEL to another model / enable billing in Google AI Studio.";
    return (
      "Gemini API quota or rate limit reached (free tier may be exhausted for this model)." +
      suffix
    );
  }

  if (e instanceof Error && e.message.includes("API key")) {
    return "Gemini rejected the request. Check GEMINI_API_KEY in .env.local.";
  }
  return "AI failed to respond. Check GEMINI_API_KEY and GEMINI_MODEL.";
}
