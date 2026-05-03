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

type Body = { sessionId?: string; force?: boolean };

function extractCandidateMessageBodies(transcript: string): string[] {
  return transcript
    .split(/\n\n---\n\n/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.startsWith("Candidate:"))
    .map((chunk) => chunk.slice("Candidate:".length).trimStart());
}

/**
 * Each evidence quote must appear verbatim inside at least one candidate turn.
 * (Previously we required substring `Candidate: ${quote}` which only worked when
 * the quote started at the beginning of the message — mid-message excerpts always failed.)
 */
function verifyQuotes(
  evaluation: EvaluationReport,
  transcript: string,
  opts?: { minQuoteLen?: number },
) {
  const minLen = opts?.minQuoteLen ?? 20;
  const bodies = extractCandidateMessageBodies(transcript);
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();

  return evaluation.evidenceQuotes.every((q) => {
    const quote = q.quote.trim();
    if (quote.length < minLen) return false;
    if (bodies.some((body) => body.includes(quote))) return true;
    const qn = norm(quote);
    if (qn.length < minLen) return false;
    return bodies.some((body) => norm(body).includes(qn));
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
    const forceEnd = body.force === true;

    if (!coverageSummary.complete && !forceEnd) {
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
    const coverageNote =
      forceEnd && !coverageSummary.complete
        ? `\n\nIMPORTANT: The candidate ended the interview early. Mandatory coverage was NOT complete.\nMissing areas: ${coverageSummary.missing.join("; ") || "unknown"}.\nScore conservatively and list missingEvidence accordingly — do not infer facts not in the transcript.\n`
        : "";

    const evaluationContext = `RUBRIC SUMMARY:
${agentSummary}

COVERAGE SUMMARY:
${formatCoverageForPrompt(coverageSummary)}${coverageNote}`;

    const quoteOpts =
      forceEnd && !coverageSummary.complete ? { minQuoteLen: 12 } : undefined;

    let evaluation: EvaluationReport | undefined;
    try {
      let attempts = 0;
      while (attempts < 3) {
        evaluation = await generateEvaluation(
          transcript,
          hasInterviewMaterials(materials) ? materials : undefined,
          evaluationContext,
        );

        if (verifyQuotes(evaluation, transcript, quoteOpts)) {
          break;
        }

        attempts++;
      }

      if (!evaluation || !verifyQuotes(evaluation, transcript, quoteOpts)) {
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

    return NextResponse.json({
      sessionId,
      evaluation,
      ...(forceEnd && !coverageSummary.complete
        ? { coverageIncomplete: true as const }
        : {}),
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
