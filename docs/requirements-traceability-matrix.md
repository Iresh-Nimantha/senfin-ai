# Phase 19 Requirements Traceability Matrix

| Requirement | Implementation | Verification | Status |
| --- | --- | --- | --- |
| Simplified `senfin.` welcome screen with inline `en`/`si`/`ta` switcher | `src/components/chat/WelcomeScreen.tsx`, `src/lib/i18n/dictionaries.ts`, `src/App.tsx` | Playwright Round 1 & 2 screenshots (`en`/`si`/`ta`, dark, mobile `390px`) | **Complete** |
| Minimal TopBar without permanent `Questionnaire`/`Readiness`/`Corrections` buttons | `src/components/chat/TopBar.tsx` | Playwright `badHeader: []`, `hasFakeNotifBadge: false` | **Complete** |
| Calm contextual registration progress without `DB stage` / `Phase 15` jargon | `src/components/onboarding/OnboardingStageBar.tsx`, `src/App.tsx` | Playwright `hasDbStageLeak: false`, `hasPhase15Leak: false` | **Complete** |
| Hide applicant-facing `System & security readiness` menu item | `src/components/profile/ProfileMenu.tsx` | TypeScript check & code review | **Complete** |
| Consolidate 63 legacy Generative UI types into 12 reusable families | `src/components/generative-ui/consolidated/mapping.ts`, `ActionSuggestions.tsx` | `tests/phase19.test.ts` (`63 → 12`, `0` unmapped, `81%` reduction) | **Complete** |
| Plain-language persona v1.1.0 & zero technical leak labels | `server/agent/persona.ts`, `src/components/chat/MessageList.tsx` | `tests/phase19.test.ts`, Playwright `hasGroqLabel: false`, `hasSenfinAiLabel: true` | **Complete** |
| Deterministic Sri Lankan NIC decoder (`old_9_vx` & `new_12_digit`, DOB cross-check, `encoded_not_verified`) | `server/identity/nic-decoder.ts` | `tests/phase19.test.ts` (valid old/new, leap year, mismatch, minor) | **Complete** |
| Selfie screening policy preserving human review & WhatsApp video call | `server/identity/selfie-screening-policy.ts` | `tests/phase19.test.ts` (blurry retake, uncertain AI escalation, no auto-reject) | **Complete** |
| Natural-language profile interpreter refusing to infer PEP/FATCA/TIN/income/consent | `server/onboarding/conversational-extractor.ts` | `tests/phase19.test.ts` (5 safe fields as `suggested`, 6 restricted blocked) | **Complete** |
| No fake unread guest notifications | `src/App.tsx` | Playwright Round 2 (`headerButtons` clean, `hasFakeNotifBadge: false`) | **Complete** |
| Live Supabase DB, OAuth, SMS OTP, Admin Dashboard, CSE CDS API, Legal Sign-off | External provisioning & stakeholder approvals | Previously documented in `docs/production-readiness-report.md` | **HOLD (External Blocker)** |
