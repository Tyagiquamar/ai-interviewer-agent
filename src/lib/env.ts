function required(name: string): string {
  const v = process.env[name];
  if (!v?.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v.trim();
}

export function getGeminiApiKey() {
  return required("GEMINI_API_KEY");
}

export function getGeminiModel() {
  /** Default: Gemini 2.5 Flash (override with GEMINI_MODEL in .env). */
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

export function getSupabaseUrl() {
  return required("NEXT_PUBLIC_SUPABASE_URL");
}

/**
 * Reject anon/publishable keys in the service-role slot (common dashboard mix-up).
 * @see https://supabase.com/docs/guides/getting-started/api-keys
 */
export function getSupabaseServiceRoleKey() {
  const key = required("SUPABASE_SERVICE_ROLE_KEY");

  if (key.startsWith("sb_publishable_")) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is a publishable (anon) key. Use a secret key from Supabase (sb_secret_…) or the legacy service_role JWT — Settings → API → Secret keys / Legacy service_role.",
    );
  }

  if (key.startsWith("eyJ")) {
    try {
      const parts = key.split(".");
      const body = parts[1];
      if (body) {
        const padded = body.replace(/-/g, "+").replace(/_/g, "/");
        const json = JSON.parse(
          Buffer.from(padded, "base64").toString("utf8"),
        ) as { role?: string };
        if (json.role === "anon") {
          throw new Error(
            "SUPABASE_SERVICE_ROLE_KEY is an anon JWT. Paste the service_role secret (or sb_secret_…) instead.",
          );
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes("SUPABASE_SERVICE_ROLE_KEY")) {
        throw e;
      }
      /* ignore malformed JWT shape; Supabase may validate */
    }
  }

  return key;
}

export function getDeepgramApiKey() {
  return required("DEEPGRAM_API_KEY");
}

/** Override default STT model (e.g. nova-2, nova-3). */
export function getDeepgramSttModel() {
  return process.env.DEEPGRAM_STT_MODEL?.trim() || "nova-3";
}

/** Aura TTS voice model id. */
export function getDeepgramTtsModel() {
  return process.env.DEEPGRAM_TTS_MODEL?.trim() || "aura-2-athena-en";
}
