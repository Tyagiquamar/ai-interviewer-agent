# Implementation document — AI Interviewer Agent

This document describes **approach**, **technical decisions**, and **practical challenges** for the structured AI interviewer product. For setup and user-facing behavior, see [README.md](./README.md).

---

## 1. Goals and approach

**Goal:** Run a **controlled** technical interview (not an open-ended chatbot), persist a **real transcript**, then produce a **single structured hiring report** grounded in what the candidate actually said.

**Approach in one sentence:** combine (a) **server-derived coverage checks** over the transcript, (b) **prompt-injected coverage directives** every turn, (c) optional **per-turn rubric + agent state** for steering, and (d) a **final evaluator** call with strict **Zod** validation and **quote verification** before persisting results.

The interviewer persona name defaults to **Morgan** (`NEXT_PUBLIC_INTERVIEWER_NAME` can override).

---

## 2. Architecture

All **Gemini** and **Supabase** access runs in **Next.js App Router API routes** (server-only). The browser never holds API keys for Gemini or the Supabase service role.

| Layer | Responsibility |
|--------|----------------|
| **UI** | Landing (`/`), chat (`/interview/[sessionId]`), report (`/report/[sessionId]`). Optional Deepgram voice path reuses the same message API. |
| **API** | `POST /api/interview/start`, `message`, `end`; `GET /api/interview/[id]`; supporting STT/TTS/dev routes. |
| **Persistence** | Supabase: `interview_sessions`, `messages`; completed sessions store `evaluation_json` and optional `agent_state_json`. |

```mermaid
flowchart LR
  subgraph client [Browser]
    Chat[Interview chat]
    Report[Report page]
  end
  subgraph next [Next.js server]
    Start[POST start]
    Msg[POST message]
    End[POST end]
    Get[GET session]
  end
  subgraph data [Backend]
    S[(Supabase)]
    G[Gemini]
  end
  Chat --> Start
  Chat --> Msg
  Chat --> End
  Chat --> Get
  Report --> Get
  Start --> S
  Msg --> S
  Msg --> G
  End --> S
  End --> G
  Get --> S
```

---

## 3. Interview control (three interacting mechanisms)

### 3.1 Static opening (code, not model)

The **first** assistant line is produced in-app (`static-opening.ts`) so every session starts with the same handshake and asks for introduction + career direction. **Gemini is not called** for that row. The model’s first generated reply happens **after** the first user message.

**Why:** avoids the model skipping intros or jumping straight into stack grilling before the candidate speaks.

### 3.2 Structured phase hints (`interview-coverage.ts`)

`INTERVIEW_COVERAGE`-style logic defines **phases** (intro, academics, technical, languages, ratings, follow-ups), **minimum generated interviewer turns** before honoring an auto-close token, and helpers like `getInterviewCoverageSnapshot` used when building the next reply.

This is **about interview shape and closing rules**, not the same code as transcript evidence scoring.

### 3.3 Verified coverage (`coverage-state.ts`)

`buildCoverageSummary` scans **candidate + interviewer** text with **regex/heuristic evidence** (e.g. intro depth, academic hints, technical keywords, language mentions, 1–5 self-ratings with justification, depth of follow-ups). It yields:

- per-item `missing` | `partial` | `complete`
- `complete: boolean` for **all** mandatory buckets
- `nextRequiredQuestion` — machine-facing hint for prompts and for **409** responses when end is blocked

**Why separate from the model:** the server can **prove** gaps to the UI and API without trusting the LLM to self-audit.

### 3.4 Prompt injection

Each `POST /api/interview/message` builds:

- **Coverage directive** from `interview-coverage` (structured) + **verified** block from `coverage-state` (formatted for the model).

The interviewer system prompt (`prompts.ts`) instructs the model to **obey both** and not declare the interview closed while verified coverage is incomplete (unless product policy allows otherwise).

---

## 4. Per-turn rubric and agent steering

For user turns after the first, when there is a clear **last question / last answer** pair, the server may call `generateTurnRubricEvaluation` (Gemini JSON with schema). That produces numeric dimensions, strengths/weaknesses, and a follow-up hint.

- **Decision layer:** `agent-decision.ts` turns rubric scores into a steering mode.
- **State:** `agent-state.ts` persists rolling aggregates into `agent_state_json` for the **final** evaluator summary.

**Failure mode:** Gemini sometimes returns **truncated JSON** or **empty arrays**. Mitigations in code:

- Retry once with stricter wording (`gemini.ts`).
- Larger `maxOutputTokens` for the rubric call.
- `normalizeTurnRubricPayload` in `rubric.ts` before Zod parse (defaults for empty strengths/weaknesses, numeric clamps).

If rubric generation still fails, the message route **logs and continues** — the candidate still gets a reply; only steering quality degrades for that turn.

---

## 5. Ending the interview and final evaluation

### 5.1 API contract

`POST /api/interview/end` body: `{ sessionId, force?: boolean }`.

- **`force: false` (default):** if `buildCoverageSummary(...).complete` is false, respond **409** with `missingCoverage` and `nextRequiredQuestion`. No evaluation spend.
- **`force: true`:** skip that gate; still generate evaluation. Context passed to the evaluator notes **early end** and lists missing coverage so scores stay conservative and `missingEvidence` can reflect reality.

Re-calling end on an already **completed** session with stored JSON returns **cached** evaluation (idempotent, avoids duplicate Gemini cost).

### 5.2 Evaluator and quote verification

`generateEvaluation` sends transcript + optional JD/resume + rubric/coverage summaries. The model must return JSON matching `evaluation.ts` (Zod), including **`evidenceQuotes`** (min 3).

**Challenge:** the model often quotes **mid-message** excerpts. An early bug required the substring `` `Candidate: ${quote}` `` to appear literally, which **only works** if the quote starts at the beginning of the candidate turn.

**Decision:** verify each quote by checking it appears as a **contiguous substring inside at least one candidate message body** (split transcript on `Candidate:` blocks), with an optional whitespace-normalized fallback (`end/route.ts`).

**Retries:** up to **three** evaluation attempts if quotes fail verification; slightly relaxed minimum quote length when `force` end with incomplete coverage.

### 5.3 Quote prompt alignment

`buildEvaluatorPrompt` explicitly tells the model that quotes may be **any verbatim excerpt** from a candidate block, not only text immediately after the `Candidate:` label—matching server verification.

---

## 6. Frontend: interview exit UX

**Challenge:** `POST /api/interview/end` can take **tens of seconds** (large Gemini payload). The button showed “Finishing…” with no context; **client** `router.push` occasionally failed to navigate after success.

**Decisions:**

- **Always send `force: true`** from the production “End interview” button so candidates consistently get a report without fighting mandatory coverage in the UI. (APIs and scripts can still use strict gating.)
- **Full navigation** on success: `window.location.assign(\`/report/${sessionId}\`)` so the browser always loads the report.
- **AbortController** with a **120s** timeout; surfaced error if the request hangs.
- **`endInterviewInFlightRef`** to avoid overlapping end requests (e.g. auto-end + manual click).
- Short **helper copy** while waiting (“Generating your report — often 30–90 seconds…”).

---

## 7. Automation script

`scripts/quick-interview.mjs` (+ `npm run quick-interview`) drives the same HTTP API as the UI:

1. `POST /api/interview/start` with resume text (and optional `JOB_DESCRIPTION` env).
2. Several **canned long candidate turns** to enrich the transcript.
3. `POST /api/interview/end` with `force: true`.
4. Writes `report-<sessionId>.json` and prints evaluation JSON.

Requires a running Next server and valid `.env` (same as the app).

---

## 8. Storage and security (summary)

- **Service role** Supabase client only in API routes; RLS stays on for direct anon access patterns we don’t rely on.
- **Materials** (JD/resume) stored on the session row; size sanitization in `interview-materials.ts`.
- **No Gemini** calls from the browser; voice/STT use separate routes with their own keys.

---

## 9. Challenges and known limits

| Area | Issue | Mitigation / note |
|------|--------|-------------------|
| **Latency** | One round-trip per user message (DB + Gemini + optional rubric + DB). | Typing indicator; end step explicitly labeled as slow; consider streaming later. |
| **Cost** | Long transcripts and large evaluator `maxOutputTokens`. | Cache completed evaluations; rubric failures don’t block chat. |
| **Model format** | JSON truncation, markdown fences despite `responseMimeType: json`. | `parseModelJsonResponse` fence stripping; retries; rubric normalization. |
| **Quote QA** | Evaluator paraphrases instead of copying. | Verification + retries + clarified prompt. |
| **Coverage vs UX** | Strict gating frustrates users who want a partial report. | `force` end + UI always forcing; evaluator warned when coverage incomplete. |
| **Auth** | No first-class candidate accounts. | Sessions are unscoped UUIDs; adding auth needs RLS policies and `user_id` on sessions. |

---

## 10. File map

| Concern | Primary files |
|--------|----------------|
| Prompts | `src/lib/prompts.ts` |
| Gemini | `src/lib/gemini.ts`, `src/lib/gemini-errors.ts` |
| Coverage (heuristic) | `src/lib/coverage-state.ts` |
| Coverage (phases / close rules) | `src/lib/interview-coverage.ts` |
| Rubric / agent | `src/lib/rubric.ts`, `src/lib/agent-decision.ts`, `src/lib/agent-state.ts` |
| Evaluation schema | `src/lib/evaluation.ts` |
| Interview flow API | `src/app/api/interview/start/route.ts`, `message/route.ts`, `end/route.ts`, `[id]/route.ts` |
| Chat UI | `src/components/InterviewRoom.tsx` |
| Quick run | `scripts/quick-interview.mjs`, `scripts/resume-quamar-tyagi.txt` (sample) |

---

## 11. What we would extend next

- **Streaming** interviewer tokens to reduce perceived latency.
- **User accounts** + session ownership in Supabase with RLS.
- **Stronger quote QA** (e.g. fuzzy match with character edit distance) only when strict substring fails.
- **E2E tests** for coverage transitions and end/idempotent behavior **without** live Gemini (fixtures + mocked routes).

---

*Last aligned with implementation details: transcript quote verification, `force` end behavior, client navigation/timeout fixes, rubric normalization, and `quick-interview` automation.*
