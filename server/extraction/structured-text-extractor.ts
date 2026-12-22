import { runDeterministicTextExtraction } from './local-fields';
export { runDeterministicTextExtraction };
import { loadExtractionPolicyConfig } from './extraction-policy';
import {
  buildStructuredRepairPrompt,
  buildStructuredTextExtractionPrompt,
} from './prompts/extraction-prompts';
import {
  resolveFieldSpecsForDocument,
  structuredTextExtractionOutputSchema,
  type StructuredTextExtractionOutput,
} from './schemas/document-schemas';
import { EXTRACTION_PROMPT_VERSION } from './types';

function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

export interface StructuredExtractionRunResult {
  status: 'executed_groq' | 'executed_deterministic_fallback' | 'skipped_no_text' | 'failed';
  output: StructuredTextExtractionOutput | null;
  modelIdentifier: string | null;
  promptVersion: string | null;
  externalAiUsed: boolean;
  repairedAttemptUsed: boolean;
  warnings: string[];
}

async function callGroqJsonCompletion(params: {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  timeoutMs: number;
}): Promise<{ ok: true; content: string } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model,
        temperature: 0,
        max_tokens: 1400,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: params.system },
          { role: 'user', content: params.user },
        ],
      }),
    });
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = stripCodeFences(json.choices?.[0]?.message?.content ?? '');
    if (!content) return { ok: false, error: 'Empty completion content' };
    return { ok: true, content };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.name : 'Network error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Validates raw JSON string against `structuredTextExtractionOutputSchema` with optional single bounded repair pass.
 * Exported directly so tests can verify malformed-output rejection and repair handling cleanly.
 */
export function parseStructuredExtractionResponse(rawContent: string): {
  ok: true;
  data: StructuredTextExtractionOutput;
} | {
  ok: false;
  errors: string[];
} {
  try {
    const cleaned = stripCodeFences(rawContent);
    const parsed: unknown = JSON.parse(cleaned);
    const validated = structuredTextExtractionOutputSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        ok: false,
        errors: validated.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
      };
    }
    return { ok: true, data: validated.data };
  } catch (err) {
    return {
      ok: false,
      errors: [`JSON parse error: ${err instanceof Error ? err.message : 'invalid JSON'}`],
    };
  }
}

/**
 * Executes structured extraction from OCR or native PDF text.
 * Uses Groq ONLY when external AI is explicitly enabled AND GROQ_API_KEY is configured.
 * Otherwise executes the deterministic local fallback extractor (zero fabricated values).
 */
export async function extractStructuredFieldsFromText(params: {
  documentType: string;
  pages: Array<{ pageNumber: number; text: string }>;
  timeoutMs?: number;
}): Promise<StructuredExtractionRunResult> {
  const nonEmptyPages = params.pages.filter((p) => p.text.trim().length > 0);
  if (nonEmptyPages.length === 0) {
    return {
      status: 'skipped_no_text',
      output: null,
      modelIdentifier: null,
      promptVersion: null,
      externalAiUsed: false,
      repairedAttemptUsed: false,
      warnings: ['No extracted text available for structured field extraction.'],
    };
  }

  const policy = loadExtractionPolicyConfig();
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  const model = policy.groqExtractionModel;

  if (!policy.externalAiEnabled || !apiKey || !model) {
    const fallback = runDeterministicTextExtraction({
      documentType: params.documentType,
      pages: nonEmptyPages,
    });
    return {
      status: 'executed_deterministic_fallback',
      output: fallback,
      modelIdentifier: 'deterministic_label_extractor_v1',
      promptVersion: null,
      externalAiUsed: false,
      repairedAttemptUsed: false,
      warnings: [
        policy.externalAiEnabled
          ? 'GROQ_API_KEY or model unavailable; used local deterministic label extractor.'
          : 'External AI text extraction disabled by policy; used local deterministic label extractor.',
      ],
    };
  }

  const timeoutMs = params.timeoutMs ?? 25_000;
  const prompt = buildStructuredTextExtractionPrompt({
    documentType: params.documentType,
    pages: nonEmptyPages,
  });

  const firstAttempt = await callGroqJsonCompletion({
    apiKey,
    model,
    system: prompt.system,
    user: prompt.user,
    timeoutMs,
  });

  if (!firstAttempt.ok) {
    const fallback = runDeterministicTextExtraction({
      documentType: params.documentType,
      pages: nonEmptyPages,
    });
    return {
      status: 'executed_deterministic_fallback',
      output: fallback,
      modelIdentifier: 'deterministic_label_extractor_v1',
      promptVersion: EXTRACTION_PROMPT_VERSION,
      externalAiUsed: false,
      repairedAttemptUsed: false,
      warnings: [`Groq structured extraction failed (${firstAttempt.error}); fell back to local deterministic extractor.`],
    };
  }

  const parsedFirst = parseStructuredExtractionResponse(firstAttempt.content);
  if (parsedFirst.ok) {
    return {
      status: 'executed_groq',
      output: parsedFirst.data,
      modelIdentifier: model,
      promptVersion: EXTRACTION_PROMPT_VERSION,
      externalAiUsed: true,
      repairedAttemptUsed: false,
      warnings: parsedFirst.data.warnings,
    };
  }

  // Bounded single repair attempt for malformed output
  const repairPrompt = buildStructuredRepairPrompt({
    invalidOutput: firstAttempt.content,
    validationErrors: parsedFirst.errors,
  });
  const secondAttempt = await callGroqJsonCompletion({
    apiKey,
    model,
    system: repairPrompt.system,
    user: repairPrompt.user,
    timeoutMs,
  });

  if (secondAttempt.ok) {
    const parsedSecond = parseStructuredExtractionResponse(secondAttempt.content);
    if (parsedSecond.ok) {
      return {
        status: 'executed_groq',
        output: parsedSecond.data,
        modelIdentifier: model,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        externalAiUsed: true,
        repairedAttemptUsed: true,
        warnings: [...parsedSecond.data.warnings, 'Initial model output required one bounded schema repair pass.'],
      };
    }
  }

  return {
    status: 'failed',
    output: null,
    modelIdentifier: model,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    externalAiUsed: true,
    repairedAttemptUsed: true,
    warnings: [
      `Model output failed schema validation after bounded repair (${parsedFirst.errors.slice(0, 3).join('; ')}).`,
    ],
  };
}
