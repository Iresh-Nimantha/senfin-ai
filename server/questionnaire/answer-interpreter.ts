import { getServerConfig } from '../config/env';
import { getAllowedFieldKeys, findQuestionTemplateByFieldKey } from './question-catalog';
import { groqAnswerExtractionOutputSchema } from './schemas';
import {
  ANSWER_EXTRACTION_PROMPT_VERSION,
  type InterpretedAnswerCandidate,
  type QuestionnaireQuestion,
} from './types';

const AMBIGUOUS_SINGLE_REPLIES = new Set([
  'yes',
  'no',
  'ok',
  'okay',
  'sure',
  'correct',
  'that is correct',
  'same',
  'the same',
  'the same one',
  'same one',
  'yup',
  'yep',
  'nope',
  'agreed',
  'i agree',
  'fine',
  'ඔව්',
  'නැත',
  'හරි',
  'ஆம்',
  'இல்லை',
  'சரி',
]);

export interface AnswerInterpretationResult {
  promptVersion: string;
  providerUsed: 'groq_structured' | 'deterministic_fallback';
  candidates: InterpretedAnswerCandidate[];
  clarificationNeeded: boolean;
  clarificationQuestion: string | null;
  requiresExplicitConfirmation: true;
}

/**
 * Safe deterministic natural-language candidate parser used both as an offline fallback
 * (when GROQ_API_KEY is unset) and as a strict pre-filter for ambiguous replies.
 * NEVER guesses compliance/legal consent and NEVER auto-persists values.
 */
export function interpretAnswerDeterministically(params: {
  messageText: string;
  messageId: string;
  activeQuestions: readonly QuestionnaireQuestion[];
}): AnswerInterpretationResult {
  const raw = params.messageText.trim();
  const lower = raw.toLowerCase().replace(/[.!?]+$/g, '').trim();
  const allowedKeys = new Set(params.activeQuestions.map((q) => q.fieldKey));
  const candidates: InterpretedAnswerCandidate[] = [];

  // Block ambiguous replies from silently answering declarations or legal consents
  if (AMBIGUOUS_SINGLE_REPLIES.has(lower) || lower === 'i work privately') {
    return {
      promptVersion: ANSWER_EXTRACTION_PROMPT_VERSION,
      providerUsed: 'deterministic_fallback',
      candidates: [
        {
          fieldKey: params.activeQuestions[0]?.fieldKey ?? 'unknown_field',
          proposedValue: null,
          sourceMessageId: params.messageId,
          interpretationStatus: 'ambiguous',
          ambiguityReason:
            lower === 'i work privately'
              ? 'Could mean employed in the private sector or self-employed. Please clarify.'
              : 'Short acknowledgment cannot be applied reliably to a specific field or legal declaration.',
          requiresConfirmation: true,
        },
      ],
      clarificationNeeded: true,
      clarificationQuestion:
        lower === 'i work privately'
          ? 'Do you mean you are employed by a private company, or self-employed running your own business?'
          : 'Could you specify which field or question your reply refers to? Short replies like "Yes" or "Same" are never applied automatically to declarations.',
      requiresExplicitConfirmation: true,
    };
  }

  // Employment status multi-signal detection (non-compliance)
  if (allowedKeys.has('employment_status')) {
    if (/\bself[- ]?employed\b|\bown business\b|\bfreelanc/i.test(raw)) {
      candidates.push({
        fieldKey: 'employment_status',
        proposedValue: 'self_employed',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    } else if (/\bretired\b/i.test(raw)) {
      candidates.push({
        fieldKey: 'employment_status',
        proposedValue: 'retired',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    } else if (/\bstudent\b/i.test(raw)) {
      candidates.push({
        fieldKey: 'employment_status',
        proposedValue: 'student',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    } else if (/\bunemployed\b/i.test(raw)) {
      candidates.push({
        fieldKey: 'employment_status',
        proposedValue: 'unemployed',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    } else if (/\bemployed\b|\bwork(?:ing)? at\b|\bwork(?:ing)? for\b/i.test(raw)) {
      candidates.push({
        fieldKey: 'employment_status',
        proposedValue: 'employed',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    }
  }

  // Business / practice description
  if (allowedKeys.has('business_name') && /\brun (?:a |my )?([a-z0-9 &,'-]{3,60})/i.test(raw)) {
    const match = raw.match(/\brun (?:a |my )?([a-z0-9 &,'-]{3,60})/i);
    const val = match?.[1]?.trim();
    if (val) {
      candidates.push({
        fieldKey: 'business_name',
        proposedValue: val,
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    }
  }

  // Correspondence address same / different
  if (allowedKeys.has('correspondence_same_as_residential')) {
    if (/correspondence.{0,24}(same|match)/i.test(raw) || /same as (my )?residential/i.test(raw)) {
      candidates.push({
        fieldKey: 'correspondence_same_as_residential',
        proposedValue: 'same',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    } else if (/correspondence.{0,24}different/i.test(raw) || /different correspondence/i.test(raw)) {
      candidates.push({
        fieldKey: 'correspondence_same_as_residential',
        proposedValue: 'different',
        sourceMessageId: params.messageId,
        interpretationStatus: 'proposed',
        ambiguityReason: null,
        requiresConfirmation: true,
      });
    }
  }

  // Reject any accidental legal/compliance inference from plain chat
  const filtered = candidates.filter((c) => {
    const tmpl = findQuestionTemplateByFieldKey(c.fieldKey);
    return tmpl && !tmpl.isComplianceQuestion;
  });

  if (filtered.length === 0) {
    return {
      promptVersion: ANSWER_EXTRACTION_PROMPT_VERSION,
      providerUsed: 'deterministic_fallback',
      candidates: [],
      clarificationNeeded: true,
      clarificationQuestion:
        'I could not map that message confidently to an open questionnaire field. Please use the form directly or state the field name and value clearly.',
      requiresExplicitConfirmation: true,
    };
  }

  return {
    promptVersion: ANSWER_EXTRACTION_PROMPT_VERSION,
    providerUsed: 'deterministic_fallback',
    candidates: filtered,
    clarificationNeeded: false,
    clarificationQuestion: null,
    requiresExplicitConfirmation: true,
  };
}

/**
 * Validates any raw AI extraction JSON against strict Zod schemas + approved field allowlist.
 * Never allows arbitrary field injection or compliance auto-confirmation.
 */
export function sanitizeGroqExtractionCandidates(
  rawJson: unknown,
  messageId: string,
  activeFieldKeys: ReadonlySet<string>,
): AnswerInterpretationResult | null {
  const parsed = groqAnswerExtractionOutputSchema.safeParse(rawJson);
  if (!parsed.success) {
    return null;
  }

  const registryKeys = getAllowedFieldKeys();
  const safeCandidates: InterpretedAnswerCandidate[] = parsed.data.candidates.map((c) => {
    if (!registryKeys.has(c.fieldKey) || !activeFieldKeys.has(c.fieldKey)) {
      return {
        ...c,
        proposedValue: null,
        sourceMessageId: messageId,
        interpretationStatus: 'rejected_unallowed_field',
        ambiguityReason: 'Field is not in the active approved questionnaire.',
        requiresConfirmation: true,
      };
    }
    const tmpl = findQuestionTemplateByFieldKey(c.fieldKey);
    if (tmpl?.isComplianceQuestion) {
      return {
        ...c,
        proposedValue: null,
        sourceMessageId: messageId,
        interpretationStatus: 'requires_clarification',
        ambiguityReason:
          'Compliance and legal declarations must be selected explicitly in the form card.',
        requiresConfirmation: true,
      };
    }
    return {
      ...c,
      sourceMessageId: messageId,
      requiresConfirmation: true,
    };
  });

  return {
    promptVersion: ANSWER_EXTRACTION_PROMPT_VERSION,
    providerUsed: 'groq_structured',
    candidates: safeCandidates,
    clarificationNeeded:
      parsed.data.clarificationNeeded ||
      safeCandidates.some(
        (c) =>
          c.interpretationStatus === 'ambiguous' ||
          c.interpretationStatus === 'requires_clarification',
      ),
    clarificationQuestion: parsed.data.clarificationQuestion,
    requiresExplicitConfirmation: true,
  };
}

/**
 * Server-side conversational answer interpretation using Groq structured JSON output
 * with strict minimal context (zero raw NIC/TIN/bank values transmitted to the LLM).
 */
export async function interpretConversationalAnswer(params: {
  questionnaireId: string;
  messageId: string;
  messageText: string;
  activeQuestions: readonly QuestionnaireQuestion[];
}): Promise<AnswerInterpretationResult> {
  const rawLower = params.messageText.trim().toLowerCase().replace(/[.!?]+$/g, '').trim();
  if (AMBIGUOUS_SINGLE_REPLIES.has(rawLower) || rawLower === 'i work privately') {
    return interpretAnswerDeterministically({
      messageText: params.messageText,
      messageId: params.messageId,
      activeQuestions: params.activeQuestions,
    });
  }

  const config = getServerConfig();
  if (!config.groqConfigured) {
    return interpretAnswerDeterministically({
      messageText: params.messageText,
      messageId: params.messageId,
      activeQuestions: params.activeQuestions,
    });
  }

  // Transmit ONLY minimal non-sensitive metadata (no raw NIC, bank account, or TIN values!)
  const safeFieldSpec = params.activeQuestions
    .filter((q) => !q.isComplianceQuestion && q.editableState === 'editable')
    .slice(0, 12)
    .map((q) => ({
      fieldKey: q.fieldKey,
      label: q.label.en,
      allowedOptions: q.allowedOptions.map((o) => o.value),
    }));

  const activeFieldKeys = new Set(safeFieldSpec.map((f) => f.fieldKey));
  const systemPrompt = [
    `You extract structured candidate questionnaire answers (prompt ${ANSWER_EXTRACTION_PROMPT_VERSION}).`,
    `Active questionnaire: ${params.questionnaireId}.`,
    'Rules:',
    '1. Only emit fieldKey values from the provided allowed list.',
    '2. Never infer or guess answers the applicant did not explicitly state.',
    '3. Never emit compliance, PEP, FATCA, tax residency, or consent values.',
    '4. If the message is ambiguous, set interpretationStatus="ambiguous" and clarificationNeeded=true.',
    '5. Always set requiresConfirmation=true.',
    'Return strict JSON matching { candidates: [{ fieldKey, proposedValue, sourceMessageId, interpretationStatus, ambiguityReason, requiresConfirmation }], clarificationNeeded, clarificationQuestion }.',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.groqApiKey}`,
      },
      body: JSON.stringify({
        model: config.groqModel,
        response_format: { type: 'json_object' },
        temperature: 0,
        max_tokens: 500,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              messageId: params.messageId,
              allowedFields: safeFieldSpec,
              applicantMessage: params.messageText.slice(0, 800),
            }),
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      return interpretAnswerDeterministically({
        messageText: params.messageText,
        messageId: params.messageId,
        activeQuestions: params.activeQuestions,
      });
    }

    const payload = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      return interpretAnswerDeterministically({
        messageText: params.messageText,
        messageId: params.messageId,
        activeQuestions: params.activeQuestions,
      });
    }

    const sanitized = sanitizeGroqExtractionCandidates(
      JSON.parse(content),
      params.messageId,
      activeFieldKeys,
    );
    if (!sanitized) {
      return interpretAnswerDeterministically({
        messageText: params.messageText,
        messageId: params.messageId,
        activeQuestions: params.activeQuestions,
      });
    }
    return sanitized;
  } catch {
    return interpretAnswerDeterministically({
      messageText: params.messageText,
      messageId: params.messageId,
      activeQuestions: params.activeQuestions,
    });
  } finally {
    clearTimeout(timer);
  }
}
