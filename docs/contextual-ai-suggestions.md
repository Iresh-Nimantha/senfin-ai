# Contextual AI Suggestions (Phase 19)

Contextual suggestions guide applicants gently forward without crowding the workspace with permanent toolbar controls.

## Component
- **`src/components/generative-ui/consolidated/ActionSuggestions.tsx`** (Consolidated Family 1/12).
- Renders a compact group labeled `Suggested next steps` beneath the latest completed assistant message.
- Caps inline suggestions at **3 items** (`maxItems={3}`) to keep cognitive load low.
- Supports optional allowlisted action kinds: `prompt`, `upload_document`, `open_messages`, and `review_details`.

## Welcome Screen Suggestions
- Before any conversation starts, `WelcomeScreen` displays **4 calm entry cards** localized in English, Sinhala, and Tamil:
  1. `Open a CDS account`
  2. `Learn about investing`
  3. `Required documents`
  4. `About Senfin`
- When an authenticated applicant has live contextual suggestions from `auth.context.suggestions`, the welcome grid adapts dynamically (capped at 4).

## Guardrails
- No suggestion may trigger irreversible mutations (final submission, consent acceptance, or outbound broker messages) without explicit confirmation inside the conversation UI.
- Suggestions never expose internal workflow codes, DB table names, or tool identifiers.
