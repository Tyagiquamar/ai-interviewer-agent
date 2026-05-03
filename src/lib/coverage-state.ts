export type CoverageStatus = "missing" | "partial" | "complete";

export type CoverageItem = {
  key: string;
  label: string;
  status: CoverageStatus;
  evidence: string[];
  missingReason?: string;
};

export type LanguageSignal = {
  name: string;
  rating?: number;
  justification?: string;
};

export type CoverageSummary = {
  items: CoverageItem[];
  languages: LanguageSignal[];
  followupCount: number;
  complete: boolean;
  missing: string[];
  nextRequiredQuestion: string;
};

type MessageRow = { role: string; content: string };

const LANGUAGE_NAMES = [
  "javascript",
  "typescript",
  "python",
  "java",
  "c++",
  "cpp",
  "c#",
  "csharp",
  "go",
  "golang",
  "rust",
  "php",
  "ruby",
  "swift",
  "kotlin",
  "scala",
  "sql",
  "html",
  "css",
  "dart",
  "r",
  "matlab",
];

const ACADEMIC_HINT =
  /\b(degree|bachelor|b\.?tech|btech|b\.?e\.?|college|university|school|cgpa|gpa|academic|semester|graduat|diploma|master|m\.?tech|mtech|coursework)\b/i;
const TECH_HINT =
  /\b(project|built|developed|implemented|api|backend|frontend|database|system|architecture|debug|deploy|production|algorithm|coding|repository|service|app|application|feature|scalab|performance)\b/i;
const INTRO_HINT =
  /\b(i am|i'm|my name|currently|experience|working as|looking for|next role|career|background)\b/i;
const RATING_HINT =
  /\b([1-5])\s*(?:\/|out of)\s*5\b|\brate(?: myself)?\s*(?:as|at)?\s*([1-5])\b|\b([1-5])\s*star\b/i;
const JUSTIFICATION_HINT =
  /\b(because|since|as i|worked|used|built|experience|comfortable|confident|projects?|years?)\b/i;

function candidateMessages(messages: MessageRow[]): string[] {
  return messages
    .filter((m) => m.role === "user")
    .map((m) => m.content.trim())
    .filter(Boolean);
}

function assistantMessages(messages: MessageRow[]): string[] {
  return messages
    .filter((m) => m.role === "assistant")
    .map((m) => m.content.trim())
    .filter(Boolean);
}

function firstEvidence(messages: string[], pattern: RegExp, minWords = 4): string[] {
  const found = messages.find((m) => {
    const words = m.split(/\s+/).filter(Boolean).length;
    return words >= minWords && pattern.test(m);
  });
  return found ? [found.slice(0, 260)] : [];
}

function languagePattern(name: string): RegExp {
  if (name === "c++" || name === "cpp") return /\b(c\+\+|cpp)\b/i;
  if (name === "c#" || name === "csharp") return /\b(c#|csharp)\b/i;
  if (name === "r") return /\br\b/i;
  return new RegExp(`\\b${name}\\b`, "i");
}

export function extractLanguageSignals(messages: MessageRow[]): LanguageSignal[] {
  const text = candidateMessages(messages).join("\n");
  const lower = text.toLowerCase();
  const signals: LanguageSignal[] = [];

  for (const name of LANGUAGE_NAMES) {
    if (!languagePattern(name).test(lower)) continue;
    const display =
      name === "cpp"
        ? "C++"
        : name === "csharp"
          ? "C#"
          : name === "golang"
            ? "Go"
            : name.toUpperCase() === name
              ? name
              : name.charAt(0).toUpperCase() + name.slice(1);

    const nearby = text
      .split(/\n|(?<=[.!?])\s+/)
      .filter((line) => languagePattern(name).test(line))
      .join(" ");
    const ratingMatch = nearby.match(RATING_HINT) ?? text.match(RATING_HINT);
    const rating = ratingMatch
      ? Number(ratingMatch[1] ?? ratingMatch[2] ?? ratingMatch[3])
      : undefined;

    signals.push({
      name: display,
      rating: rating && rating >= 1 && rating <= 5 ? rating : undefined,
      justification: JUSTIFICATION_HINT.test(nearby) ? nearby.slice(0, 220) : undefined,
    });
  }

  const unique = new Map<string, LanguageSignal>();
  for (const s of signals) unique.set(s.name.toLowerCase(), s);
  return [...unique.values()];
}

function item(
  key: string,
  label: string,
  evidence: string[],
  partial: boolean,
  missingReason: string,
): CoverageItem {
  return {
    key,
    label,
    status: evidence.length ? "complete" : partial ? "partial" : "missing",
    evidence,
    ...(evidence.length ? {} : { missingReason }),
  };
}

export function buildCoverageSummary(messages: MessageRow[]): CoverageSummary {
  const candidates = candidateMessages(messages);
  const assistants = assistantMessages(messages);
  const allCandidateText = candidates.join("\n");
  const languages = extractLanguageSignals(messages);
  const languagesWithRatings = languages.filter((l) => l.rating && l.justification);
  const allMentionedLanguagesRated =
    languages.length > 0 && languagesWithRatings.length === languages.length;
  const followupCount = Math.max(0, assistants.length - 1);

  const introEvidence = candidates.length
    ? firstEvidence(candidates.slice(0, 2), INTRO_HINT, 6)
    : [];
  const academicEvidence = firstEvidence(candidates, ACADEMIC_HINT, 5);
  const technicalEvidence = firstEvidence(candidates, TECH_HINT, 8);
  const languageEvidence = languages.length
    ? [`Mentioned languages: ${languages.map((l) => l.name).join(", ")}`]
    : [];
  const ratingEvidence = allMentionedLanguagesRated
    ? [
        `Self-ratings with justification: ${languagesWithRatings
          .map((l) => `${l.name} ${l.rating}/5`)
          .join(", ")}`,
      ]
    : [];
  const followupEvidence =
    followupCount >= 6 && /\b(trade.?off|debug|design|different|challenge|problem|why|how)\b/i.test(
      `${assistants.join("\n")}\n${allCandidateText}`,
    )
      ? [`At least ${followupCount} generated interviewer turns with transcript-grounded probing.`]
      : [];

  const items = [
    item(
      "candidate_introduction",
      "Candidate introduction",
      introEvidence,
      candidates.length > 0,
      "Candidate has not given a meaningful self-introduction and career direction.",
    ),
    item(
      "academic_background",
      "Academic background",
      academicEvidence,
      ACADEMIC_HINT.test(allCandidateText),
      "Academic background has not been covered with enough detail.",
    ),
    item(
      "technical_background",
      "Technical / coding background",
      technicalEvidence,
      TECH_HINT.test(allCandidateText),
      "Technical work, coding experience, or project ownership is still thin.",
    ),
    item(
      "programming_languages",
      "Programming languages known",
      languageEvidence,
      /\blanguage|stack|technology|tech stack\b/i.test(allCandidateText),
      "Programming languages have not been clearly identified.",
    ),
    item(
      "language_self_ratings",
      "Self-rating for each language",
      ratingEvidence,
      RATING_HINT.test(allCandidateText),
      "At least one language needs a 1-5 self-rating with concrete justification.",
    ),
    item(
      "logical_followups",
      "Logical follow-up questions",
      followupEvidence,
      followupCount >= 3,
      "The interview needs more transcript-grounded follow-up depth before evaluation.",
    ),
  ];

  const missing = items
    .filter((i) => i.status !== "complete")
    .map((i) => i.label);

  const next = items.find((i) => i.status !== "complete");
  const nextRequiredQuestion = next
    ? next.key === "language_self_ratings"
      ? "Ask the candidate to rate each language they mentioned from 1 to 5 and justify each rating with evidence."
      : next.key === "programming_languages"
        ? "Ask which programming languages and ecosystems they actively use, and where they are strongest."
        : next.key === "academic_background"
          ? "Ask about their academic background, relevant coursework, projects, and how it supports their engineering path."
          : next.key === "technical_background"
            ? "Ask for a concrete technical project or coding experience, including ownership, complexity, and trade-offs."
            : next.key === "logical_followups"
              ? "Ask a deeper follow-up tied to a prior answer: trade-offs, debugging, design choices, or what they would change."
              : "Ask for a concise self-introduction and what they are looking for in their next role."
    : "All mandatory coverage is complete; the interview may close.";

  return {
    items,
    languages,
    followupCount,
    complete: missing.length === 0,
    missing,
    nextRequiredQuestion,
  };
}

export function formatCoverageForPrompt(summary: CoverageSummary): string {
  return [
    "=== VERIFIED COVERAGE STATE (server-derived; mandatory) ===",
    `Completion: ${summary.complete ? "complete" : "incomplete"}`,
    `Missing/partial: ${summary.missing.length ? summary.missing.join(", ") : "none"}`,
    `Next required interviewer move: ${summary.nextRequiredQuestion}`,
    "Coverage items:",
    ...summary.items.map(
      (i) =>
        `- ${i.label}: ${i.status}${
          i.evidence.length ? ` | evidence: ${i.evidence.join(" / ")}` : ` | gap: ${i.missingReason}`
        }`,
    ),
    "=== END VERIFIED COVERAGE STATE ===",
  ].join("\n");
}
