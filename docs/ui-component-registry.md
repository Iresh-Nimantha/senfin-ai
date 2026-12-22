# UI Component Registry

All components live in modular folders under `src/components/` and use semantic design tokens.

## 1. Application Shell (`src/components/chat/`)

- `Sidebar.tsx` — `260px` collapsible desktop rail & mobile drawer with New chat, search filter, date-grouped threads (`Today`, `Yesterday`, `Previous 7 days`, `Older`), inline rename, archive/unarchive toggle, delete confirmation dialog, Settings, and Help & support.
- `TopBar.tsx` — `56–60px` sticky header with mobile drawer toggle, active conversation title, contextual status, `NotificationBell`, and `ProfileMenu`.
- `WelcomeScreen.tsx` — Minimal ChatGPT-style welcome state with official `SenfinMark`, localized EN/SI/TA greeting, and 4 starter prompts.
- `MessageComposer.tsx` — `24px`-radius composer with auto-growing textarea, Shift+Enter newline handling, Enter submit, gated camera/upload popover menu, staged attachment preview/remove chip, draft persistence, and send/stop button.
- `MessageList.tsx` — Scrollable message timeline rendering all 12 conversation primitives plus strict allowlisted generative UI blocks and scroll-to-bottom control.

## 2. Conversation Message Primitives (`src/components/chat/messages.tsx`)

1. `UserMessage`
2. `AssistantMessage`
3. `MarkdownResponse`
4. `StreamingMessage`
5. `SourceReferences`
6. `SuggestedQuestions`
7. `ToolActivityIndicator`
8. `MessageActions`
9. `MessageError`
10. `RetryResponse`
11. `ConversationEmptyState`
12. `ConversationSkeleton`

## 3. Settings & Support

- `src/components/settings/SettingsDialog.tsx` — Tabbed dialog for Profile, Appearance (`Light`, `Dark`, `System` + `EN`, `සිංහල`, `தமிழ்`), Memory & privacy (draft clearing), and an isolated `UI gallery (21)` showcasing every generative UI component using synthetic fixtures.
- `src/components/support/HelpDialog.tsx` — Help & support overview, onboarding security gate notice, and contact guidance.

## 4. Generative UI Registry (`src/components/generative-ui/`)

Implemented in `cards.tsx`, `forms.tsx`, and dispatched strictly by `registry.tsx`:
- `AuthenticationCard` (UI complete; live Google OAuth backend pending)
- `PhoneVerificationCard` (UI complete; live SMS OTP backend pending)
- `RegistrationStepper` (UI complete; maps 5 UI stages to `verify`, `complete`, `review`)
- `DocumentRequirementsCard` (UI complete)
- `DocumentUploadCard` (UI complete; uploads gated by `ENABLE_DOCUMENT_UPLOADS=false`)
- `DocumentPreviewCard` (UI complete; live signed URL preview pending)
- `DocumentQualityCard` (UI complete; OCR/vision check backend pending)
- `ExtractionProgressCard` (UI complete; live queue backend pending)
- `ExtractedFieldsForm` (UI complete with React Hook Form + Zod; DB write pending)
- `FieldConflictCard` (UI complete; live conflict persistence pending)
- `MissingInformationForm` (UI complete; DB write pending)
- `CategoryConfirmationCard` (UI complete; live `category_confirmations` write pending)
- `ApplicationSummaryCard` (UI complete; live DB summary pending)
- `ConsentCard` (UI complete; checkboxes never auto-checked; submission disabled)
- `SubmissionReadinessCard` (UI complete; submission blocked via server `403`)
- `ApplicationStatusCard` (UI complete; supports all 8 authoritative DB statuses)
- `AdviserCard` (UI complete; live directory lookup pending)
- `NotificationCard` (UI complete; live notification feed pending)
- `HumanMessageCard` (UI complete; live `broker_messages` Realtime pending)
- `CorrectionRequestCard` (UI complete; live `broker_decision_requests` pending)
- `ErrorRecoveryCard` (UI complete)

## 5. Accessible UI Primitives (`src/components/ui/`)

`avatar`, `button`, `dialog`, `dropdown-menu`, `input`, `popover`, `separator`, `skeleton`, `textarea`, `tooltip`.
