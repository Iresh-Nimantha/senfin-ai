# Conversational Answer Extraction

Implemented in `server/questionnaire/answer-interpreter.ts` with client-side preview mirror (`parsePreviewConversationalReply`) for unauthenticated walkthroughs.

## Pipeline
1. **Ambiguity Pre-Filter**: Short/ambiguous replies (`"Yes"`, `"No"`, `"OK"`, `"Same"`, `"The same one"`, `"I work privately"`, `"ඔව්"`, `"නැත"`, `"ஆம்"`, `"இல்லை"`) immediately return `clarificationNeeded: true` without mutating any field.
2. **Groq Structured Extraction (when `GROQ_API_KEY` is configured)**:
   - Prompt version: `2026.13.1-interpret`.
   - Transmits **only** minimal non-sensitive active field metadata (`fieldKey`, `label`, `allowedOptions`). Raw NIC, TIN, and bank account numbers are never sent to the LLM context.
   - `response_format: { type: 'json_object' }`, `temperature: 0`, 15-second timeout.
3. **Strict Sanitization (`sanitizeGroqExtractionCandidates`)**:
   - Validates output against `groqAnswerExtractionOutputSchema`.
   - Rejects any `fieldKey` outside the approved registry or active questionnaire (`rejected_unallowed_field`).
   - Blocks compliance, PEP, FATCA, tax residency, and consent inferences (`requires_clarification` with `proposedValue: null`).
   - Forces `requiresConfirmation: true` on every candidate.
4. **Deterministic Fallback**: Used automatically when `GROQ_API_KEY` is unset, upstream errors occur, or JSON validation fails.

## Confirmation Policy
Extracted conversational answers never auto-confirm or auto-persist; applicants must review proposed candidates in the form and explicitly confirm.
