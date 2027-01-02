import { runDeterministicTextExtraction } from './local-fields';
export { runDeterministicTextExtraction };
import { loadExtractionPolicyConfig } from './extraction-policy';
import { getServerConfig } from '../config/env';
import {
  buildStructuredRepairPrompt,
  buildStructuredTextExtractionPrompt,
} from './prompts/extraction-prompts';
import {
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
}): Promise<{ ok: true; content: string } | { ok: false; error: string; retryAfterMs?: number }> {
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
        ...(/^openai\/gpt-oss-(20|120)b$/.test(params.model) ? { reasoning_effort: 'low' } : {}),
        temperature: 0,
        max_tokens: 2400,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: params.system },
          { role: 'user', content: params.user },
        ],
      }),
    });
    if (!resp.ok) {
      await resp.body?.cancel();
      const seconds = Number(resp.headers.get('retry-after'));
      return { ok: false, error: `HTTP ${resp.status}`, retryAfterMs: seconds > 0 ? seconds * 1000 : undefined };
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

// Keep provider cooldowns local to this server instance.
const limitedUntil = new Map<string, number>();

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
  let model = policy.groqExtractionModel;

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

  const deadline = performance.now() + (params.timeoutMs ?? 25_000);
  const remaining = () => Math.max(0, Math.floor(deadline - performance.now()));
  const prompt = buildStructuredTextExtractionPrompt({
    documentType: params.documentType,
    pages: nonEmptyPages,
  });

  const fallbackModel = getServerConfig().groqFallbackModel;
  const limited = (name: string) => (limitedUntil.get(name) ?? 0) > Date.now();
  if (limited(model) && fallbackModel && !limited(fallbackModel)) model = fallbackModel;
  const request = {
    apiKey,
    system: prompt.system,
    user: prompt.user,
  };
  const attempt = async (name: string) => {
    if (limited(name)) return { ok: false as const, error: 'HTTP 429' };
    const result = await callGroqJsonCompletion({ ...request, model: name, timeoutMs: remaining() });
    if (!result.ok && result.error === 'HTTP 429') {
      limitedUntil.set(name, Date.now() + Math.min(result.retryAfterMs ?? 15_000, 60_000));
    }
    return result;
  };
  let firstAttempt = await attempt(model);
  if (!firstAttempt.ok && /^(HTTP (408|429|5\d\d)|TypeError|Network error)$/.test(firstAttempt.error)
      && remaining() > 1500) {
    if (fallbackModel && fallbackModel !== model && !limited(fallbackModel)) {
      model = fallbackModel;
      firstAttempt = await attempt(model);
    } else if (firstAttempt.error !== 'HTTP 429' && !firstAttempt.retryAfterMs) {
      await new Promise(resolve => setTimeout(resolve, 300));
      firstAttempt = await attempt(model);
    }
  }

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
  const secondAttempt = remaining() > 1000 ? await callGroqJsonCompletion({
    apiKey,
    model,
    system: repairPrompt.system,
    user: repairPrompt.user,
    timeoutMs: remaining(),
  }) : { ok: false as const, error: 'Extraction deadline reached' };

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

  const fallback = runDeterministicTextExtraction({
    documentType: params.documentType,
    pages: nonEmptyPages,
  });
  return {
    status: 'executed_deterministic_fallback',
    output: fallback,
    modelIdentifier: 'deterministic_label_extractor_v1',
    promptVersion: EXTRACTION_PROMPT_VERSION,
    externalAiUsed: true,
    repairedAttemptUsed: true,
    warnings: [
      `Model output failed schema validation after bounded repair (${parsedFirst.errors.slice(0, 3).join('; ')}); fell back to local deterministic extractor.`,
    ],
  };
}
