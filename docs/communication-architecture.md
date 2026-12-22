# Communication Architecture — Phase 16

## Overview
Phase 16 introduces secure, two-way communication between applicants and authorized Senfin broker staff over the existing shared Supabase backend contract without creating a duplicate staff management dashboard or separate messaging database.

## Runtime Stack
- Frontend: Vite + React 19 + TypeScript (`src/components/communication/`, `src/components/notifications/`, `src/lib/realtime/`)
- Backend: Express + TypeScript (`server/communication/`, `server/broker/`, `server/notifications/`, `server/routes/phase16-routes.ts`)
- Migration Review Draft: `supabase/migrations/0014_communication_notifications_realtime_review.sql` (unexecuted, pending approval)

## Module Boundaries
- **Communication Engine (`server/communication/`)**: Types, Zod schemas, content validation, applicant & staff authorization, keyset pagination, idempotent repository, forward-only delivery states, read receipts, event emission, reply preparation, minimized AI context builder, and orchestrating service.
- **Broker & Adviser Services (`server/broker/`)**: Broker company info, adviser assignment lookup, assignment routing context, and permitted contact actions. Never fabricates contacts or assignments.
- **Notification Engine (`server/notifications/`)**: Registry of 12 committed domain events, deduplication, repository with non-destructive archive, delivery dispatch keeping unconfigured channels disabled, preferences, read state, and cursor recovery.
- **Agent Tools (`server/agent/tools/definitions.ts`)**: 14 new Phase 16 tools integrated with existing broker/notification tools (**122 unique tools total**).

## Honest Operational State
- Unauthenticated API calls fail closed with HTTP `401`.
- Direct live PostgreSQL schema inspection and Realtime WebSocket verification remain gated pending Supabase publishable key configuration and approved migration execution.
