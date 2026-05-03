import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { devErrorPayload, hintForSupabaseError } from "@/lib/supabase-errors";
import { sanitizeInterviewMaterials } from "@/lib/interview-materials";
import {
  buildStaticOpeningMessage,
  sanitizeCandidateFirstName,
} from "@/lib/static-opening";

type Body = {
  jobDescription?: string | null;
  resumeText?: string | null;
  candidateFirstName?: string | null;
};

export async function POST(request: Request) {
  let body: Body = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Body;
    }
  } catch {
    body = {};
  }

  const materials = sanitizeInterviewMaterials({
    jobDescription: body.jobDescription,
    resumeText: body.resumeText,
  });

  const candidateFirstName = sanitizeCandidateFirstName(body.candidateFirstName);
  const opening = buildStaticOpeningMessage(candidateFirstName);

  try {
    const supabase = getSupabaseAdmin();

    const { data: sessionRow, error: sessionErr } = await supabase
      .from("interview_sessions")
      .insert({
        status: "active",
        job_description: materials.jobDescription || null,
        resume_text: materials.resumeText || null,
      })
      .select("id")
      .single();

    if (sessionErr || !sessionRow) {
      console.error(sessionErr);
      const hint = hintForSupabaseError(sessionErr);
      return NextResponse.json(
        {
          error: hint
            ? `Failed to create interview session. ${hint}`
            : "Failed to create interview session",
          ...devErrorPayload(sessionErr),
        },
        { status: 500 },
      );
    }

    const sessionId = sessionRow.id as string;

    const { data: msgRow, error: msgErr } = await supabase
      .from("messages")
      .insert({
        session_id: sessionId,
        role: "assistant",
        content: opening,
      })
      .select("id, role, content, created_at")
      .single();

    if (msgErr || !msgRow) {
      console.error(msgErr);
      await supabase.from("interview_sessions").delete().eq("id", sessionId);
      return NextResponse.json(
        { error: "Failed to store opening message" },
        { status: 500 },
      );
    }

    await supabase
      .from("interview_sessions")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", sessionId);

    return NextResponse.json({
      sessionId,
      messages: [msgRow],
    });
  } catch (e) {
    console.error(e);
    const msg =
      e instanceof Error && e.message.startsWith("Missing required environment")
        ? e.message
        : "Server configuration error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
