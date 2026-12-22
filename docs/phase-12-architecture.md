# Phase 12 Architecture

- **Runtime**: Vite + React 19 + TypeScript + Express (`server.ts`) — NOT Next.js App Router.
- **Core Package**: `/server/reconciliation/` (22 focused deterministic modules).
- **Routes**: `/server/routes/phase12-routes.ts` (supersedes Phase 11 duplicate `/api/applications/:id/field-conflicts`).
- **SQL Review Draft**: `/supabase/migrations/0011_reconciliation_conflicts_review.sql` (unapplied review-only draft; total 11 drafts `0001`–`0011`).
- **UI**: `/src/components/reconciliation/SmartDefaultsReviewCard.tsx` + enhanced `FieldConflictCard` inside `/src/components/generative-ui/cards.tsx`.
- **Agent Tools**: 8 new native tools appended to `/server/agent/tools/definitions.ts` (71 unique tools total; reuses `get_field_conflicts`, `get_missing_fields`, `prepare_document_replacement`).
- **Rule Version**: `2026.12.1`.
