# Communication Security Policy — Phase 16

## Protections Implemented & Tested
- **Fail-Closed Auth**: All 15 endpoints in `server/routes/phase16-routes.ts` return `401` when unauthenticated (verified live via `curl` for messages, notifications, and preferences).
- **Ownership & Scope**: Cross-user, cross-application, sender-impersonation, arbitrary staff recipient, and formal-type spoofing attempts are blocked deterministically.
- **Staff RBAC**: Reconciles active status, AAL2, send permission, broker company, branch, and assignment scope.
- **XSS & Markup Prevention**: Blocks `<script>`, `<iframe>`, `javascript:`, `data:text/html`, and inline `on*=` handlers; React rendering never uses `dangerouslySetInnerHTML`.
- **Prompt Injection Defense**: Detects `prompt_injection_signal` and wraps human message bodies in inert `<broker_message_untrusted_data>` tags.
- **Idempotency & Anti-Spoof**: Explicit user Send action required; replay with identical `clientRequestId` returns existing record without duplicate events; applicants cannot edit staff read receipts.
- **Transport Hygiene**: CSRF origin validation, rate limiting, and `Cache-Control: private, no-store, max-age=0` on all Phase 16 routes.
- **Logout Hygiene**: `realtimeConnectionManager.resetAll()` disconnects channels and clears seen-event caches on sign-out.
