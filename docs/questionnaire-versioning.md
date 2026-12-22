# Questionnaire Versioning

Implemented in `server/questionnaire/questionnaire-versioning.ts` and exported from `server/questionnaire/types.ts`.

## Tracked Version Constants
- `QUESTIONNAIRE_RULES_VERSION`: `2026.13.1`
- `QUESTIONNAIRE_SCHEMA_VERSION`: `1.0.0`
- `FIELD_REGISTRY_VERSION`: `2026.13.1-fields`
- `ANSWER_EXTRACTION_PROMPT_VERSION`: `2026.13.1-interpret`
- `COMPLIANCE_QUESTION_PACK_VERSION`: `2026.13.1-pending-legal-signoff`
- `referenceDataVersion`: dynamically sourced from bank/branch reference directory (`pending_approved_seed` until official import).

## Staleness Detection
`detectQuestionnaireStaleness(savedStamp, currentStamp)` checks whether any saved draft or previously generated questionnaire mismatches:
- `rulesVersion`
- `fieldRegistryVersion`
- `referenceDataVersion`
- `applicationRevision`

When stale, `QuestionnaireDefinition.isStale` is set to `true` with explicit `stalenessReasons` so applicants re-review impacted answers rather than silently relying on outdated rules.

## System Readiness Exposure
`/api/health` and `/api/system/status` expose `phase: 'phase-13'`, `adaptiveFormsEnabled: true`, and `questionnaireRulesVersion: '2026.13.1'`.
