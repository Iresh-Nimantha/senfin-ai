import { loadExtractionPolicyConfig } from './extraction-policy';
import { buildVisionExtractionPrompt, PROMPT_IDS } from './prompts/extraction-prompts';
import { visionExtractionOutputSchema } from './schemas/document-schemas';
import { EXTRACTION_PROMPT_VERSION } from './types';
import type { VisionExtractionProvider, VisionExtractRequest, VisionExtractResult } from './vision-provider';

function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

/**
 * Independent Groq Vision extractor.
 * - Strictly privacy-gated behind BOTH GROQ_VISION_APPROVED=true AND DOCUMENT_EXTERNAL_AI_ENABLED=true.
 * - Receives NO prior OCR output so visual extraction cannot anchor on OCR errors.
 * - Verifies configured model dynamically via /models (no hardcoded retired models).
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
      // Confirm configured vision model exists on provider
      const modelsResp = await fetch('https://api.groq.com/openai/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      if (!modelsResp.ok) {
        return {
          status: 'unavailable_no_model',
          output: null,
          modelIdentifier: visionModel,
          promptVersion: PROMPT_IDS.visionExtraction,
          durationMs: Date.now() - startedAt,
          errorCode: 'PROVIDER_AUTH_OR_UNREACHABLE',
          message: `Groq models endpoint returned HTTP ${modelsResp.status}.`,
        };
      }
      const modelsJson = (await modelsResp.json()) as { data?: Array<{ id?: string }> };
      const availableIds = new Set((modelsJson.data ?? []).map((m) => String(m.id || '')));
      if (!availableIds.has(visionModel)) {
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
          max_tokens: 1200,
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
      const parsedJson: unknown = JSON.parse(rawContent);
      const validated = visionExtractionOutputSchema.safeParse(parsedJson);

      if (!validated.success) {
        return {
          status: 'failed',
          output: null,
          modelIdentifier: visionModel,
          promptVersion: EXTRACTION_PROMPT_VERSION,
          durationMs: Date.now() - startedAt,
          errorCode: 'INVALID_MODEL_OUTPUT',
          message: 'Vision model output failed strict schema validation.',
        };
      }

      return {
        status: 'ok',
        output: validated.data,
        modelIdentifier: visionModel,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        durationMs: Date.now() - startedAt,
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
