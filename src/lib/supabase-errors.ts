import type { PostgrestError } from "@supabase/supabase-js";

/** Maps common PostgREST/Postgres errors to fix hints for this MVP. */
export function hintForSupabaseError(err: PostgrestError | null): string | null {
  if (!err) return null;
  const msg = `${err.message ?? ""} ${err.details ?? ""} ${err.hint ?? ""}`.toLowerCase();
  const code = err.code ?? "";

  if (
    code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("relation") && msg.includes("unknown")
  ) {
    return "Run supabase/schema.sql in the Supabase SQL Editor so interview_sessions and messages exist.";
  }

  if (
    code === "42501" ||
    msg.includes("permission denied") ||
    msg.includes("row-level security") ||
    msg.includes("violates row-level security")
  ) {
    return "SUPABASE_SERVICE_ROLE_KEY must be the service_role secret (Settings → API), not the anon/publishable key.";
  }

  if (msg.includes("invalid api key") || msg.includes("jwt")) {
    return "Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY — copy them fresh from Supabase Settings → API.";
  }

  return null;
}

export function devErrorPayload(err: PostgrestError | null) {
  if (process.env.NODE_ENV !== "development" || !err) return {};
  return {
    details: [err.message, err.details, err.hint].filter(Boolean).join(" — ") || undefined,
  };
}
