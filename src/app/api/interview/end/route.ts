import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { buildEvaluatorTranscript } from "@/lib/prompts";
import { generateEvaluation } from "@/lib/gemini";
import {
  geminiFailureMessage,
  isGeminiQuotaOrRateLimit,
  parseRetryAfterSeconds,
} from "@/lib/gemini-errors";
import {
  hasInterviewMaterials,
  sanitizeInterviewMaterials,
} from "@/lib/interview-materials";
import { parseEvaluationJson } from "@/lib/evaluation";
import type { EvaluationReport } from "@/lib/evaluation";
import { formatAgentStateForFinalReport, parseAgentState } from "@/lib/agent-state";
import { buildCoverageSummary, formatCoverageForPrompt } from "@/lib/coverage-state";

type Body = { sessionId?: string };

function verifyQuotes(evaluation: EvaluationReport, transcript: string) {
  return evaluation.evidenceQuotes.every((q) => {
    return q.quote.length > 20 && transcript.includes(`Candidate: ${q.quote}`);
  });
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const sessionId = body.sessionId?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data: session, error: sErr } = await supabase
      .from("interview_sessions")
      .select("id, status, evaluation_json, job_description, resume_text, agent_state_json")
      .eq("id", sessionId)
      .maybeSingle();

    if (sErr || !session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    if (session.status === "completed" && session.evaluation_json) {
      try {
        const evaluation = parseEvaluationJson(session.evaluation_json);
        return NextResponse.json({ sessionId, evaluation, cached: true });
      } catch (e) {
        console.error(e);
        return NextResponse.json(
          { error: "Stored evaluation was invalid; contact support" },
          { status: 500 },
        );
      }
    }

    const { data: dbMessages, error: listErr } = await supabase
      .from("messages")
      .select("role, content")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    if (listErr || !dbMessages?.length) {
      return NextResponse.json(
        { error: "No messages found for this session" },
        { status: 400 },
      );
    }

    const transcript = buildEvaluatorTranscript(dbMessages);
    const coverageSummary = buildCoverageSummary(dbMessages);

    if (!coverageSummary.complete) {
      return NextResponse.json(
        {
          error:
            "Interview is incomplete. Cover the missing mandatory areas before generating the final evaluation.",
          missingCoverage: coverageSummary.missing,
          nextRequiredQuestion: coverageSummary.nextRequiredQuestion,
        },
        { status: 409 },
      );
    }

    const materials = sanitizeInterviewMaterials({
      jobDescription: session.job_description ?? "",
      resumeText: session.resume_text ?? "",
    });

    const agentSummary = formatAgentStateForFinalReport(
      parseAgentState(session.agent_state_json),
    );
    const evaluationContext = `RUBRIC SUMMARY:
${agentSummary}

COVERAGE SUMMARY:
${formatCoverageForPrompt(coverageSummary)}`;

    let evaluation: EvaluationReport | undefined;
    try {
      let attempts = 0;
      while (attempts < 2) {
        evaluation = await generateEvaluation(
          transcript,
          hasInterviewMaterials(materials) ? materials : undefined,
          evaluationContext,
        );

        if (verifyQuotes(evaluation, transcript)) {
          break;
        }

        attempts++;
      }

      if (!evaluation || !verifyQuotes(evaluation, transcript)) {
        throw new Error("Evaluation failed: quotes could not be verified against transcript");
      }
    } catch (e) {
      console.error(e);
      const retryAfter = parseRetryAfterSeconds(e);
      return NextResponse.json(
        {
          error: geminiFailureMessage(e),
          ...(retryAfter != null ? { retryAfterSeconds: retryAfter } : {}),
        },
        {
          status: isGeminiQuotaOrRateLimit(e) ? 429 : 502,
          ...(retryAfter != null ? { headers: { "Retry-After": String(retryAfter) } } : {}),
        },
      );
    }

    const { error: upErr } = await supabase
      .from("interview_sessions")
      .update({
        status: "completed",
        evaluation_json: evaluation,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    if (upErr) {
      console.error(upErr);
      return NextResponse.json(
        { error: "Failed to store evaluation" },
        { status: 500 },
      );
    }

    return NextResponse.json({ sessionId, evaluation });
  } catch (e) {
    console.error(e);
    const msg =
      e instanceof Error && e.message.startsWith("Missing required environment")
        ? e.message
        : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
