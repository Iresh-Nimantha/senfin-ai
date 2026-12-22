# Realtime Authorization — Phase 16

## Access Model
- Channel naming (`private:application:<id>`, `private:applicant:<id>`) provides scoping only; actual access control must be enforced server-side via Supabase Realtime private channel authorization and RLS.
- Client subscriptions pass `{ config: { private: true } }`.

## Required Database Audits (`0014_communication_notifications_realtime_review.sql`)
Before enabling live Realtime channels in production:
1. Verify `broker_messages.application_id` FK and ownership RLS policies.
2. Verify `realtime.messages` policies restrict SELECT/INSERT strictly to the application owner or authorized staff via `broker_can_access`, `broker_has_permission`, `broker_owns_application`, and `is_senfin_reviewer`.
3. Verify anonymous guests cannot subscribe to private application or applicant channels.

## Current Status
- Migration draft `0014` is review-only and has NOT been executed against production Supabase.
