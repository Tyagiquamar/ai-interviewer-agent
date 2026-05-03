import {
  GoogleGenerativeAI,
  SchemaType,
  type Content,
  type Schema,
} from "@google/generative-ai";
import { getGeminiApiKey, getGeminiModel } from "@/lib/env";
import {
  buildEvaluatorPrompt,
  buildInterviewerSystemInstruction,
  buildTurnRubricPrompt,
} from "@/lib/prompts";
import type { InterviewMaterials } from "@/lib/interview-materials";
import {
  hasInterviewMaterials,
  sanitizeInterviewMaterials,
} from "@/lib/interview-materials";
import { evaluationReportSchema } from "@/lib/evaluation";
import { parseTurnRubricResult } from "@/lib/rubric";
import { z } from "zod";

function client() {
  return new GoogleGenerativeAI(getGeminiApiKey());
}

/**
 * Gemini sometimes still returns prose or ```json fences despite responseMimeType + schema.
 * Extract a single JSON object and parse it without failing the whole turn.
 */
function parseModelJsonResponse(raw0: string, label: string): unknown {
  let raw = raw0.trim();
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)```/im);
  if (fenced?.[1]) raw = fenced[1].trim();

  const tryParse = (s: string): unknown => JSON.parse(s);

  try {
    return tryParse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return tryParse(raw.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new Error(`${label}: model returned non-JSON text`);
  }
}

export async function generateInterviewerReply(
  history: { role: "user" | "assistant"; content: string }[],
  materials: InterviewMaterials,
  coverageDirective?: string,
  agentSteeringDirective?: string,
): Promise<string> {
  const m = sanitizeInterviewMaterials(materials);
  const model = client().getGenerativeModel({
    model: getGeminiModel(),
    systemInstruction: buildInterviewerSystemInstruction(
      m,
      coverageDirective,
      agentSteeringDirective,
    ),
  });

  const contents: Content[] = history.map((h) => ({
    role: h.role === "assistant" ? "model" : "user",
    parts: [{ text: h.content }],
  }));

  const result = await model.generateContent({
    contents,
    generationConfig: { temperature: 0.65, maxOutputTokens: 1024 },
  });

  const text = result.response.text();
  if (!text?.trim()) {
    throw new Error("Empty interviewer response from model");
  }
  return text.trim();
}

const evaluationSchemaGemini = {
  type: SchemaType.OBJECT,
  properties: {
    overallScore: { type: SchemaType.NUMBER },
    confidenceScore: { type: SchemaType.NUMBER },
    strengths: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    weaknesses: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    riskFlags: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    hiringRecommendation: { type: SchemaType.STRING },
    technicalAssessment: { type: SchemaType.STRING },
    communicationAssessment: { type: SchemaType.STRING },
    culturalFit: { type: SchemaType.STRING },
    sentimentAnalysis: { type: SchemaType.STRING },
    performanceSummary: { type: SchemaType.STRING },
    detailedReasoning: { type: SchemaType.STRING },
    missingEvidence: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    nextRoundFocus: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    consistencyAnalysis: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    evidenceQuotes: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          claim: { type: SchemaType.STRING },
          quote: { type: SchemaType.STRING },
        },
        required: ["claim", "quote"],
      },
    },
    scoreJustification: { type: SchemaType.STRING },
    confidenceVsCompetence: { type: SchemaType.STRING },
  },
  required: [
    "overallScore",
    "confidenceScore",
    "strengths",
    "weaknesses",
    "riskFlags",
    "hiringRecommendation",
    "technicalAssessment",
    "communicationAssessment",
    "culturalFit",
    "sentimentAnalysis",
    "performanceSummary",
    "detailedReasoning",
    "missingEvidence",
    "nextRoundFocus",
    "consistencyAnalysis",
    "evidenceQuotes",
    "scoreJustification",
  ],
} as Schema;

const turnRubricSchemaGemini = {
  type: SchemaType.OBJECT,
  properties: {
    technical_depth: { type: SchemaType.NUMBER },
    problem_solving: { type: SchemaType.NUMBER },
    system_design: { type: SchemaType.NUMBER },
    communication: { type: SchemaType.NUMBER },
    correctness: { type: SchemaType.NUMBER },
    strengths: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    weaknesses: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    follow_up_hint: { type: SchemaType.STRING },
    confidence: { type: SchemaType.NUMBER },
  },
  required: [
    "technical_depth",
    "problem_solving",
    "system_design",
    "communication",
    "correctness",
    "strengths",
    "weaknesses",
    "follow_up_hint",
    "confidence",
  ],
} as Schema;

export async function generateTurnRubricEvaluation(
  question: string,
  answer: string,
  recentContext?: string,
) {
  const model = client().getGenerativeModel({
    model: getGeminiModel(),
    generationConfig: {
      temperature: 0.22,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      responseSchema: turnRubricSchemaGemini,
    },
  });

  const basePrompt = buildTurnRubricPrompt(question, answer, recentContext);
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? basePrompt
        : `${basePrompt}\n\nYour previous answer was invalid or truncated. Return ONE complete JSON object only. strengths and weaknesses must each be non-empty string arrays with at least one item. Every numeric field must be present.`;

    try {
      const result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      });

      let raw = result.response.text();
      if (!raw?.trim()) {
        throw new Error("Empty turn rubric response from model");
      }
      raw = raw.trim();
      const parsed = parseModelJsonResponse(raw, "Turn rubric");
      return parseTurnRubricResult(parsed);
    } catch (e) {
      lastErr = e;
    }
  }

  const msg =
    lastErr instanceof Error ? lastErr.message : "Turn rubric failed after retries";
  throw new Error(msg);
}

export async function generateEvaluation(
  transcript: string,
  materials?: InterviewMaterials,
  agentStateSummary?: string,
) {
  const m = materials
    ? sanitizeInterviewMaterials(materials)
    : sanitizeInterviewMaterials({});

  const model = client().getGenerativeModel({
    model: getGeminiModel(),
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: evaluationSchemaGemini,
    },
  });

  const prompt = buildEvaluatorPrompt(
    transcript,
    hasInterviewMaterials(m) ? m : undefined,
    agentStateSummary,
  );

  let parsed: unknown;
  let lastParseError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [
            {
              text:
                attempt === 0
                  ? prompt
                  : `${prompt}\n\nYour previous response could not be parsed as JSON. Return ONLY one valid JSON object matching the requested schema.`,
            },
          ],
        },
      ],
    });

    const raw = result.response.text()?.trim();
    if (!raw) {
      throw new Error("Empty evaluation response from model");
    }

    try {
      parsed = parseModelJsonResponse(raw, "Evaluation");
      break;
    } catch (e) {
      lastParseError = e;
    }
  }

  if (parsed == null) {
    throw new Error(
      lastParseError instanceof Error
        ? `${lastParseError.message}; evaluator parse retry failed`
        : "Evaluator returned non-JSON text",
    );
  }

  const zod = evaluationReportSchema.safeParse(parsed);
  if (!zod.success) {
    throw new Error(
      `Evaluation failed schema validation: ${z.prettifyError(zod.error)}`,
    );
  }
  return zod.data;
}
