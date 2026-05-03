import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { generateInterviewerReply, generateTurnRubricEvaluation } from "@/lib/gemini";
import {
  buildAgentSteeringDirective,
  decideAgentSteer,
} from "@/lib/agent-decision";
import {
  parseAgentState,
  type AgentState,
  updateAgentStateWithRubric,
} from "@/lib/agent-state";
import {
  geminiFailureMessage,
  isGeminiQuotaOrRateLimit,
  parseRetryAfterSeconds,
} from "@/lib/gemini-errors";
import { stripInterviewEndMarker } from "@/lib/interview-end-marker";
import {
  buildCoverageDirective,
  candidateRequestedInterviewEnd,
  getInterviewCoverageSnapshot,
  shouldRejectThinUserAnswer,
} from "@/lib/interview-coverage";
import { sanitizeInterviewMaterials } from "@/lib/interview-materials";
import { buildCoverageSummary, formatCoverageForPrompt } from "@/lib/coverage-state";

type Body = { sessionId?: string; content?: string };

function lastAssistantQuestionBeforeLatestUser(
  messages: { role: string; content: string }[],
): { question: string; answer: string } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "user") continue;
    const answer = messages[i].content as string;
    for (let j = i - 1; j >= 0; j--) {
      if (messages[j].role === "assistant") {
        return { question: messages[j].content as string, answer };
      }
    }
    return null;
  }
  return null;
}

function recentTurnContextBeforeLatestUser(
  messages: { role: string; content: string }[],
): string | undefined {
  let latestUserIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      latestUserIndex = i;
      break;
    }
  }
  if (latestUserIndex < 0) return undefined;

  return messages
    .slice(Math.max(0, latestUserIndex - 5), latestUserIndex + 1)
    .filter((m) => m.role === "assistant" || m.role === "user")
    .map((m) => {
      const label = m.role === "assistant" ? "INTERVIEWER" : "CANDIDATE";
      return `[${label}] ${String(m.content).trim()}`;
    })
    .join("\n\n");
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const sessionId = body.sessionId?.trim();
  const content = body.content?.trim();

  if (!sessionId || !content) {
    return NextResponse.json(
      { error: "sessionId and non-empty content are required" },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data: session, error: sErr } = await supabase
      .from("interview_sessions")
      .select("id, status, job_description, resume_text, agent_state_json")
      .eq("id", sessionId)
      .maybeSingle();

    if (sErr || !session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Interview is no longer active" },
        { status: 409 },
      );
    }

    const { data: priorMessages, error: priorErr } = await supabase
      .from("messages")
      .select("role, content, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    if (priorErr || !priorMessages?.length) {
      console.error(priorErr);
      return NextResponse.json(
        { error: "Failed to load conversation" },
        { status: 500 },
      );
    }

    const existingUserCount = priorMessages.filter((m) => m.role === "user").length;
    if (shouldRejectThinUserAnswer(existingUserCount + 1, content)) {
      return NextResponse.json(
        {
          error:
            "Please send a fuller answer (at least a few sentences) before continuing the interview.",
        },
        { status: 400 },
      );
    }

    const { error: userInsErr } = await supabase.from("messages").insert({
      session_id: sessionId,
      role: "user",
      content,
    });

    if (userInsErr) {
      console.error(userInsErr);
      return NextResponse.json(
        { error: "Failed to save candidate message" },
        { status: 500 },
      );
    }

    const { data: dbMessages, error: listErr } = await supabase
      .from("messages")
      .select("role, content, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    if (listErr || !dbMessages?.length) {
      console.error(listErr);
      return NextResponse.json(
        { error: "Failed to load conversation" },
        { status: 500 },
      );
    }

    const history = dbMessages.map((m) => {
      if (m.role !== "user" && m.role !== "assistant") {
        return null;
      }
      return { role: m.role, content: m.content as string };
    }).filter(Boolean) as { role: "user" | "assistant"; content: string }[];

    const candidateEnd = candidateRequestedInterviewEnd(content);
    const coverageSnapshot = getInterviewCoverageSnapshot({
      messagesChronological: dbMessages,
      candidateRequestedEnd: candidateEnd,
    });
    const verifiedCoverage = buildCoverageSummary(dbMessages);
    const coverageDirective = [
      buildCoverageDirective(coverageSnapshot),
      formatCoverageForPrompt(verifiedCoverage),
    ].join("\n\n");

    const materials = sanitizeInterviewMaterials({
      jobDescription: session.job_description ?? "",
      resumeText: session.resume_text ?? "",
    });

    const userTurnCount = dbMessages.filter((m) => m.role === "user").length;
    const baseAgentState = parseAgentState(session.agent_state_json);
    let agentSteeringDirective: string | undefined;
    let agentStateForPersist: AgentState | null = null;

    if (userTurnCount > 1) {
      const qa = lastAssistantQuestionBeforeLatestUser(dbMessages);
      if (qa?.question?.trim() && qa.answer?.trim()) {
        try {
          const rubric = await generateTurnRubricEvaluation(
            qa.question,
            qa.answer,
            recentTurnContextBeforeLatestUser(dbMessages),
          );
          const decision = decideAgentSteer(rubric);
          agentSteeringDirective = buildAgentSteeringDirective(rubric, decision);
          agentStateForPersist = updateAgentStateWithRubric(
            baseAgentState,
            rubric,
            decision.mode,
          );
        } catch (e) {
          console.error("Turn rubric / agent steering failed:", e);
        }
      }
    }

    let reply: string;
    let autoEndInterview = false;
    try {
      const raw = await generateInterviewerReply(
        history,
        materials,
        coverageDirective,
        agentSteeringDirective,
      );
      const { text, shouldAutoEnd } = stripInterviewEndMarker(raw);
      reply = text;
      autoEndInterview =
        shouldAutoEnd && coverageSnapshot.closingAllowedThisTurn && verifiedCoverage.complete;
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

    const { data: assistantRow, error: asstErr } = await supabase
      .from("messages")
      .insert({
        session_id: sessionId,
        role: "assistant",
        content: reply,
      })
      .select("id, role, content, created_at")
      .single();

    if (asstErr || !assistantRow) {
      console.error(asstErr);
      return NextResponse.json(
        { error: "Failed to save interviewer reply" },
        { status: 500 },
      );
    }

    await supabase
      .from("interview_sessions")
      .update({
        updated_at: new Date().toISOString(),
        ...(agentStateForPersist ? { agent_state_json: agentStateForPersist } : {}),
      })
      .eq("id", sessionId);

    return NextResponse.json({
      message: assistantRow,
      autoEndInterview,
      coverage: {
        phase: coverageSnapshot.phaseOneBased,
        phaseTotal: coverageSnapshot.phaseTotal,
        interviewerTurn: coverageSnapshot.generatedTurnNumber,
        minInterviewerTurnsForAutoClose: coverageSnapshot.minGeneratedForDefaultClose,
        closingAllowed: coverageSnapshot.closingAllowedThisTurn && verifiedCoverage.complete,
        complete: verifiedCoverage.complete,
        missing: verifiedCoverage.missing,
      },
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
