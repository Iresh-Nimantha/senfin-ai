# Remaining External Blockers

**Date:** 2026-12-22  
**Context:** All code-level authentication repairs, verified email reuse, UI refinements, lazy loading, build/typecheck checks, automated tests (`179/179`), and dependency audits (`0` vulnerabilities) are complete. Only genuine external/environment blockers remain before enabling full live CDS onboarding.

## 1. Manual Standalone Google OAuth Verification
- **Why blocked:** Interactive Google account selection and consent cannot be completed inside the headless container sandbox or inside the embedded AI Studio preview iframe.
- **Required action:**
  1. Confirm Supabase Auth **Redirect URLs** (`iuaezgsihmpenjtswzwa`) include:
     - `https://ais-dev-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app/auth/callback`
     - `https://ais-pre-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app/auth/callback`
  2. Open `https://ais-dev-jg34i4hblweaantlhonsyo-148240019079.asia-southeast1.run.app` directly in a standalone browser tab.
  3. Sign in with Google and confirm avatar, display name, verified email reuse, reload persistence, and sign-out behavior.

## 2. Live Supabase Database Inspection & Migration Execution
- **Why blocked:** Direct database audit/migration access is not connected in this environment (`directDatabaseAuditConnected: false`).
- **Required action:** Run read-only inspection and review/apply the ordered migration drafts under `supabase/` (including `senfin_conversations`, `assistant_messages`, RLS enablement, least-privilege `REVOKE`/`GRANT` rules, immutability triggers, and verified staff RBAC policies) before enabling live persistence or uploads.

## 3. Feature Flags & External Integrations
- **Live onboarding & uploads intentionally disabled:** `liveOnboardingEnabled: false` and `documentUploadsEnabled: false`.
- **Required integrations before enabling:**
  - Live SMS OTP provider configuration and real test-number verification.
  - External CSE/CDS and broker handover API integration.
  - External notification delivery channels (email/SMS/push) if required at launch.
  - Upstash Redis staging/production keys and pgvector embedding key if distributed rate limiting or RAG vector search is activated.

## 4. Runtime Environment Cleanup
- **Groq model alias notice:** The runtime environment still references retired `llama-3.3-70b-versatile`; `server/config/env.ts` safely substitutes `openai/gpt-oss-120b`. Update `GROQ_MODEL="openai/gpt-oss-120b"` in deployment environment settings to remove the startup notice.

## 5. Regulatory, Privacy & Stakeholder Approvals
- Legal/compliance approval for digital consent copy, privacy notices, data retention, TIN/PEP declarations, and external AI/OCR data processing agreements.
- Official bank/branch reference seed data and authorized real-document OCR accuracy sign-off.

## 6. Real-User Accessibility & Production Performance Audits
- **Accessibility:** Manual screen-reader testing (NVDA, VoiceOver, TalkBack) and native Sinhala/Tamil assistive-technology verification required before claiming WCAG 2.2 AA certification.
- **Performance:** Measure field Core Web Vitals (`p75 LCP`, `p75 INP`, `CLS`), cold/warm latency, and live Groq streaming throughput against deployed production traffic.
