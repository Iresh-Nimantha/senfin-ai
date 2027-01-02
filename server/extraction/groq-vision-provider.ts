import { loadExtractionPolicyConfig } from './extraction-policy';
import {
  buildVisionExtractionPrompt,
  buildVisionRepairPrompt,
  PROMPT_IDS,
} from './prompts/extraction-prompts';
import { visionExtractionOutputSchema } from './schemas/document-schemas';
import { EXTRACTION_PROMPT_VERSION } from './types';
import type { VisionExtractionProvider, VisionExtractRequest, VisionExtractResult } from './vision-provider';

function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

const MODELS_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedModels: { ids: Set<string>; expiresAt: number } | null = null;

async function fetchAvailableModels(
  apiKey: string,
  signal: AbortSignal,
): Promise<{ ok: true; ids: Set<string> } | { ok: false; status: number }> {
  if (cachedModels && Date.now() < cachedModels.expiresAt) {
    return { ok: true, ids: cachedModels.ids };
  }
  const resp = await fetch('https://api.groq.com/openai/v1/models', {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  });
  if (!resp.ok) return { ok: false, status: resp.status };
  const json = (await resp.json()) as { data?: Array<{ id?: string }> };
  const ids = new Set((json.data ?? []).map((m) => String(m.id || '')));
  cachedModels = { ids, expiresAt: Date.now() + MODELS_CACHE_TTL_MS };
  return { ok: true, ids };
}

function parseVisionOutput(raw: string):
  | { ok: true; data: ReturnType<typeof visionExtractionOutputSchema.parse> }
  | { ok: false; errors: string[] } {
  try {
    const parsed: unknown = JSON.parse(stripCodeFences(raw));
    const validated = visionExtractionOutputSchema.safeParse(parsed);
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
 * Independent Groq Vision extractor.
 * - Strictly privacy-gated behind BOTH GROQ_VISION_APPROVED=true AND DOCUMENT_EXTERNAL_AI_ENABLED=true.
 * - Receives NO prior OCR output so visual extraction cannot anchor on OCR errors.
 * - Verifies configured model dynamically via cached /models lookup (no hardcoded retired models).
 * - Performs at most one bounded schema repair pass if initial JSON fails validation.
 */
export class GroqVisionExtractionProvider implements VisionExtractionProvider {
  readonly identifier = 'groq_vision';

  async extractIndependent(request: VisionExtractRequest): Promise<VisionExtractResult> {
    const startedAt = Date.now();
    const policy = loadExtractionPolicyConfig();

    if (!policy.groqVisionApproved) {
      return {
        status: 'disabled_not_approved',
        output: null,
        modelIdentifier: null,
        promptVersion: PROMPT_IDS.visionExtraction,
        durationMs: Date.now() - startedAt,
        errorCode: 'EXTERNAL_AI_NOT_APPROVED',
        message:
          'External Groq Vision processing is disabled until explicit privacy and data-processing flags are enabled.',
      };
    }

    const apiKey = (process.env.GROQ_API_KEY || '').trim();
    const visionModel = policy.groqVisionModel;
    if (!apiKey || !visionModel) {
      return {
        status: 'unavailable_no_model',
        output: null,
        modelIdentifier: null,
        promptVersion: PROMPT_IDS.visionExtraction,
        durationMs: Date.now() - startedAt,
        errorCode: 'MODEL_UNAVAILABLE',
        message: 'No approved Groq Vision model or API key is configured on this server.',
      };
    }

    const timeoutMs = request.timeoutMs ?? 30_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const modelsResult = await fetchAvailableModels(apiKey, controller.signal);
      if (!modelsResult.ok) {
        return {
          status: 'unavailable_no_model',
          output: null,
          modelIdentifier: visionModel,
          promptVersion: PROMPT_IDS.visionExtraction,
          durationMs: Date.now() - startedAt,
          errorCode: 'PROVIDER_AUTH_OR_UNREACHABLE',
          message: `Groq models endpoint returned HTTP ${modelsResult.status}.`,
        };
      }
      if (!modelsResult.ids.has(visionModel)) {
        cachedModels = null;
        return {
          status: 'unavailable_no_model',
          output: null,
          modelIdentifier: visionModel,
          promptVersion: PROMPT_IDS.visionExtraction,
          durationMs: Date.now() - startedAt,
          errorCode: 'MODEL_NOT_FOUND',
          message: `Configured GROQ_VISION_MODEL (${visionModel}) is not currently listed as available by Groq.`,
        };
      }

      const prompt = buildVisionExtractionPrompt(request.documentType);
      const base64 = request.imageBuffer.toString('base64');
      const dataUrl = `data:${request.mimeType};base64,${base64}`;

      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: visionModel,
          temperature: 0,
          max_tokens: 2200,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: prompt.system },
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt.user },
                { type: 'image_url', image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      });

      if (!resp.ok) {
        return {
          status: 'failed',
          output: null,
          modelIdentifier: visionModel,
          promptVersion: EXTRACTION_PROMPT_VERSION,
          durationMs: Date.now() - startedAt,
          errorCode: resp.status === 429 ? 'RATE_LIMIT' : 'PROVIDER_ERROR',
          message: `Groq Vision returned HTTP ${resp.status}.`,
        };
      }

      const payload = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = stripCodeFences(payload.choices?.[0]?.message?.content ?? '');
      const firstParse = parseVisionOutput(rawContent);
      if (firstParse.ok) {
        return {
          status: 'ok',
          output: firstParse.data,
          modelIdentifier: visionModel,
          promptVersion: EXTRACTION_PROMPT_VERSION,
          durationMs: Date.now() - startedAt,
        };
      }

      // Single bounded JSON repair pass using the same vision model (text-only)
      const repairPrompt = buildVisionRepairPrompt({
        invalidOutput: rawContent,
        validationErrors: firstParse.errors,
      });
      const repairResp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: visionModel,
          temperature: 0,
          max_tokens: 2200,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: repairPrompt.system },
            { role: 'user', content: repairPrompt.user },
          ],
        }),
      });
      if (repairResp.ok) {
        const repairPayload = (await repairResp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const repairedRaw = stripCodeFences(repairPayload.choices?.[0]?.message?.content ?? '');
        const repairedParse = parseVisionOutput(repairedRaw);
        if (repairedParse.ok) {
          return {
            status: 'ok',
            output: {
              ...repairedParse.data,
              warnings: [
                ...(repairedParse.data.warnings ?? []),
                'Vision model response required one bounded JSON repair pass.',
              ],
            },
            modelIdentifier: visionModel,
            promptVersion: PROMPT_IDS.visionRepair,
            durationMs: Date.now() - startedAt,
          };
        }
      }

      return {
        status: 'failed',
        output: null,
        modelIdentifier: visionModel,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        durationMs: Date.now() - startedAt,
        errorCode: 'INVALID_MODEL_OUTPUT',
        message: 'Vision model output failed strict schema validation after repair.',
      };
    } catch (error) {
      const msg = error instanceof Error ? error.name : 'Error';
      return {
        status: 'failed',
        output: null,
        modelIdentifier: visionModel,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        durationMs: Date.now() - startedAt,
        errorCode: msg === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: 'Groq Vision extraction could not complete.',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
