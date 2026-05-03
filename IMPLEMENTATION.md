# Implementation notes — AI Interviewer Agent

## Architecture

The app is a standard Next.js App Router project. All persistence and model calls happen on the server:

- **UI** — Marketing-style landing (`/`), client chat shell (`/interview/[sessionId]`), and report view (`/report/[sessionId]`). The chat page loads history via `GET /api/interview/[id]` and posts user turns to `POST /api/interview/message`.
- **API routes** — Thin handlers that validate input, call Supabase admin client, and invoke Gemini helpers in `src/lib/gemini.ts`.
- **State** — No hidden server “question index.” Interview progress is implicit in the full message transcript plus the interviewer system prompt (which embeds JD/resume when provided). That keeps behavior adaptive while still enforcing coverage areas (introduction, academics, technical depth, languages + 1–5 self-ratings with justification, follow-ups).

```mermaid
flowchart LR
  subgraph client [Browser]
    Landing[Landing]
    Chat[Interview chat]
    Report[Report page]
  end
  subgraph next [Next.js server]
    Start["POST /api/interview/start"]
    Msg["POST /api/interview/message"]
    End["POST /api/interview/end"]
    Get["GET /api/interview/id"]
    Gemini[Gemini client]
    Supa[Supabase admin]
  end
  Landing --> Start
  Chat --> Msg
  Chat --> End
  Chat --> Get
  Report --> Get
  Start --> Supa
  Start --> Gemini
  Msg --> Supa
  Msg --> Gemini
  End --> Supa
  End --> Gemini
  Get --> Supa
```

## Prompt design

### Interviewer (`buildInterviewerSystemInstruction`)

- System prompt is built per session. When the candidate pastes a **job description** and/or **resume**, those blocks are included verbatim (within size caps) and the model is instructed for **Zara-style depth** after the opening.
- **Opening line:** the first assistant message in chat is **fixed in application code** (optional `Hi {firstName}, …`) and only asks for an introduction. **Gemini is not called** for that turn, so it does not jump straight into resume-specific stack questions. The model’s **first reply** comes **after** the candidate sends their introduction.
- After that, same as before: anchor on JD/resume, **2–4 threads**, **~3–4 follow-up turns per thread** (one question per message), languages + 1–5 self-ratings, etc.

### Evaluator

- Receives the transcript plus JD/resume when present for **role-fit vs resume consistency**; behavioral claims still must be tied to the live transcript.

## Storage (Supabase)

- **`interview_sessions`** — `status` (`active` | `completed`), timestamps, optional **`job_description`** / **`resume_text`** (materials for grounding interviewer + evaluator), `evaluation_json` (`jsonb` after successful end).
- **`messages`** — `session_id`, `role`, `content`, `created_at`.
- **RLS** is enabled; server uses the **service role** key only inside API routes (`src/lib/supabase/admin.ts`), which bypasses RLS. This avoids shipping table policies for an MVP while keeping direct anon access blocked.

Typing for inserts/selects lives in `src/lib/database.types.ts` so Supabase queries are not inferred as `never`.

## Product flow decisions

- **End interview** triggers evaluation generation in one shot, persists it, then navigates to the report. If the user re-calls `POST /api/interview/end`, a completed session with stored JSON returns the cached evaluation (avoids duplicate spend / conflicting writes).
- **Chat UX** — After each successful send, messages are refreshed from `GET` so the client mirrors the database source of truth (no drift between optimistic UI and UUIDs).
- **Light theme** — CSS variables in `globals.css` avoid dark-mode flipping so the “professional hiring product” look stays consistent.

## Challenges / known limits

- **Latency** — Each user message waits on Gemini + two DB round-trips; acceptable for MVP, but production might stream tokens or show richer “interviewer is typing” states.
- **Cost** — Long interviews increase prompt tokens for both interviewer and evaluator; the evaluator uses a large `maxOutputTokens` for thorough narrative.
- **RLS policies** — Current schema assumes all access is server-side. Adding Supabase Auth and browser-direct reads would require new policies keyed to `user_id` on sessions.
- **Model availability** — `GEMINI_MODEL` defaults to `gemini-2.5-flash`; override if your API key lists different model IDs (`/api/dev/gemini-models` in development).

## File map (high level)

| Area | Files |
|------|--------|
| Prompts | `src/lib/prompts.ts` |
| Model calls | `src/lib/gemini.ts` |
| Report validation | `src/lib/evaluation.ts` |
| DB | `src/lib/supabase/admin.ts`, `src/lib/database.types.ts`, `supabase/schema.sql`, `supabase/migration_add_jd_resume.sql` |
| API | `src/app/api/interview/**` |
| UI | `src/app/page.tsx`, `src/components/*`, `src/app/interview/`, `src/app/report/` |
