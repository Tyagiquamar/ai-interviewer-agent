import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { safeParseEvaluation } from "@/lib/evaluation";
import type { EvaluationReport } from "@/lib/types";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Params) {
  const { id } = await context.params;
  const sessionId = id?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data: session, error: sErr } = await supabase
      .from("interview_sessions")
      .select("id, status, created_at, updated_at, evaluation_json, job_description, resume_text")
      .eq("id", sessionId)
      .maybeSingle();

    if (sErr || !session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const { data: messages, error: mErr } = await supabase
      .from("messages")
      .select("id, role, content, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    if (mErr || !messages) {
      console.error(mErr);
      return NextResponse.json(
        { error: "Failed to load messages" },
        { status: 500 },
      );
    }

    let evaluation: EvaluationReport | null = null;
    if (session.evaluation_json) {
      const parsed = safeParseEvaluation(session.evaluation_json);
      if (parsed.success) {
        evaluation = parsed.data;
      }
    }

    return NextResponse.json({
      session: {
        id: session.id,
        status: session.status,
        created_at: session.created_at,
        updated_at: session.updated_at,
        evaluation,
        hasJobDescription: Boolean(
          session.job_description && String(session.job_description).trim(),
        ),
        hasResume: Boolean(session.resume_text && String(session.resume_text).trim()),
      },
      messages,
    });
  } catch (e) {
    console.error(e);
    const msg =
      e instanceof Error && e.message.startsWith("Missing required environment")
        ? e.message
        : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
