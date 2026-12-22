# Simplified UI Architecture (Phase 19)

**Guiding Principle:** *Maximum intelligence behind the system. Minimum complexity in front of the user.*

## Design Goals
1. Transform the applicant-facing workspace from a chat window surrounded by workflow dialogs into **one calm, continuous conversation** backed by the existing verification, extraction, validation, consent, submission, and correction engines.
2. Hide internal implementation jargon (`OCR engine`, `RLS`, `RPC`, `DB stage`, `snapshot hashes`, `validation rule IDs`, `tool names`, `LLM model names`, `Phase` numbers, and confidence scores) from ordinary applicants.
3. Preserve **100% backward compatibility** with all 63 persisted legacy Generative UI component schemas, all 144 native AI tools, and all backend API routes.

## Workspace Shell
- **Welcome Screen (`src/components/chat/WelcomeScreen.tsx`)**:
  - Minimal brand identity (`senfin.` + localized tagline).
  - Single clear heading (`How can I help you today?`) and concise subtitle.
  - 4 localized action cards (`Open a CDS account`, `Learn about investing`, `Required documents`, `About Senfin`).
  - Inline trilingual language selector (`English · සිංහල · தமிழ்`) updating `document.documentElement.lang` and authenticated profile preference.
- **Minimal TopBar (`src/components/chat/TopBar.tsx`)**:
  - Sidebar toggle, conversation title (`senfin.` when idle), optional plain-language status (`Registration in progress` / `Paused`).
  - Removed permanent `Questionnaire`, `Readiness`, and `Corrections` header buttons.
  - Notification bell shown only when authenticated or real unread notifications exist (`PREVIEW_NOTIFICATIONS` removed from guest state).
- **Contextual Registration Progress (`src/components/onboarding/OnboardingStageBar.tsx`)**:
  - Displayed only during an active or paused CDS registration journey.
  - Plain-language 5-step indicator (`Step 1 of 5: Verify`, `Documents`, `Analyze`, `Complete`, `Review`) with `Pause`/`Resume` and `Close`.
  - Removed `DB stage`, `rulesVersion`, `Questionnaire`/`Readiness` toolbar buttons, and internal `Phase 15` developer notice banner.
- **Profile Menu (`src/components/profile/ProfileMenu.tsx`)**:
  - Removed applicant-visible `System & security readiness` item; developer diagnostics remain decoupled from ordinary applicant navigation.
- **Message List (`src/components/chat/MessageList.tsx`)**:
  - Displays quiet `Senfin AI` / `Reference guidance` origin labels (never `Groq AI response` or env variable names).
  - Replaces raw internal tool-activity pills with a calm `Checking your details...` spinner while tools run.
  - Renders contextual follow-ups through the consolidated `ActionSuggestions` component (`maxItems={3}`).

## Brand Tokens Preserved
- Primary emerald `#087968`, deep emerald `#103d35`, light canvas `#ffffff` / `#f7f8fa`, soft emerald surface `#e8f5ef`, dark ink `#17221f`, and full dark-mode variant support via `@custom-variant dark`.
