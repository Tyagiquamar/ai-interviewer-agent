#!/usr/bin/env node
/**
 * Automated run: start session with resume → post canned answers → force-end → print/save report.
 *
 * Prerequisites:
 *   1. `npm run dev` (or production server) running.
 *   2. Same .env as the app (Supabase + Gemini) so API routes work.
 *
 * Usage:
 *   node scripts/quick-interview.mjs
 *   node scripts/quick-interview.mjs --url=http://localhost:3000
 *   node scripts/quick-interview.mjs path/to/resume.txt
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  let baseUrl = process.env.INTERVIEW_BASE_URL || "http://localhost:3000";
  const positional = [];
  for (const a of argv) {
    if (a.startsWith("--url=")) baseUrl = a.slice(6).replace(/\/$/, "");
    else if (!a.startsWith("--")) positional.push(a);
  }
  return { baseUrl, resumePath: positional[0] };
}

const DEFAULT_RESUME = path.join(__dirname, "resume-quamar-tyagi.txt");

function loadResume(resumePath) {
  const p = resumePath || DEFAULT_RESUME;
  return fs.readFileSync(p, "utf8").trim();
}

/** Answers phased so the mock interview transcript has intro, academics, depth, language ratings, trade-offs. */
function cannedReplies(resume) {
  return [
    `Hi, I'm Mohd Quamar Tyagi from New Delhi. I'm a software engineer focused on backend and distributed systems — most recently SDE-1 at Zomato in Gurgaon on Go, gRPC, MySQL, and MongoDB. I'm looking for a senior backend or platform role where I can own services at scale, keep latency and reliability sharp, and grow on infrastructure that matters to users.

For context, here is my background in one place:\n\n${resume}\n\nI'm happy to go deeper on any of these pieces — especially production outages we prevented by cutting redundant gRPC/MySQL round-trips, or how we integrated Zendesk/Freshdesk without duplicating state in core services.`,

    `On academics: I did my B.Tech in Computer Science and Engineering at Chandigarh Engineering College from 2021–2025 with a 7.9 CGPA. Coursework and projects lined up with systems and backend work — data structures, algorithms, OS, networking — and I pushed that into competitive programming alongside internships. The Linux Foundation internship gave me real exposure to gRPC-based control planes, Docker/Nginx, and supporting many microservices on Minikube, which carried directly into how I think about service boundaries today.`,

    `Technical experience in one concrete arc: at Zomato I profiled hot paths where we were doing redundant store reads around gRPC handlers. Removing those extra round trips improved tail latency materially at p90 while keeping correctness — the trade-off was auditing every caller so we did not skip a needed consistency check. For integrations we normalized ticketing flows into our core model so Zendesk and Freshdesk callbacks did not fork business rules. If I were to redo it, I'd add a stronger contract-testing layer earlier so refactors could not silently drop fields between services.

On ITJOBS I improved accessibility on twelve pages and shipped bot detection that cleared thousands of bad posts; that taught me to balance heuristics with false positives and to measure impact with support and product.`,

    `Programming languages I use in practice, with honest self-ratings 1–5 and why:

• C++ — 5/5. I compete at Candidate Master on Codeforces (~2030+) and use C++ for DSA daily; I'm very comfortable with STL, memory discipline, and contest-grade optimizations.
• Python — 5/5. Primary for scripts, tooling, and rapid prototyping; I trust myself to ship readable automation under time pressure.
• Go — 4/5. Production experience at Zomato on real services, concurrency patterns, and gRPC; still learning finer performance tuning vs languages I've used longer.
• JavaScript / TypeScript — 4/5. Strong in React/Node from internships and side projects; not my deepest production language compared to Go yet.
• C — 4/5. Academic and systems contexts; comfortable but I reach for Go or C++ for most new work.
• Java — 3/5. Coursework and occasional services; I can maintain code but wouldn't claim fluency equal to Go or C++.

I'm strongest where algorithms, backend services, and integrations meet — and I'm looking for a team that values measurable latency and ownership.`,
  ];
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { _raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

async function main() {
  const argv = process.argv.slice(2).filter((a) => a !== "--");
  const { baseUrl, resumePath } = parseArgs(argv);
  const resume = loadResume(resumePath);

  console.error(`Base URL: ${baseUrl}`);

  const start = await postJson(`${baseUrl}/api/interview/start`, {
    resumeText: resume,
    candidateFirstName: "Mohd Quamar",
    jobDescription:
      process.env.JOB_DESCRIPTION?.trim() ||
      "Senior / staff-oriented backend engineer: Go or similar, distributed systems, strong CS fundamentals.",
  });

  if (!start.ok) {
    console.error("start failed:", start.status, start.data);
    process.exit(1);
  }

  const sessionId = start.data.sessionId;
  if (!sessionId) {
    console.error("No sessionId in response:", start.data);
    process.exit(1);
  }

  console.error(`Session: ${sessionId}`);

  const replies = cannedReplies(resume);
  let turn = 0;
  for (const content of replies) {
    turn += 1;
    const msg = await postJson(`${baseUrl}/api/interview/message`, {
      sessionId,
      content,
    });
    if (!msg.ok) {
      console.error(`message turn ${turn} failed:`, msg.status, msg.data);
      process.exit(1);
    }
    const preview = msg.data?.message?.content?.slice(0, 160) || "";
    console.error(`Turn ${turn} assistant preview: ${preview}…`);
  }

  const end = await postJson(`${baseUrl}/api/interview/end`, {
    sessionId,
    force: true,
  });

  if (!end.ok) {
    console.error("end failed:", end.status, end.data);
    process.exit(1);
  }

  const outPath = path.join(process.cwd(), `report-${sessionId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(end.data, null, 2), "utf8");
  console.error(`Wrote ${outPath}`);
  // Echo evaluation to stdout for piping
  console.log(JSON.stringify(end.data.evaluation ?? end.data, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
