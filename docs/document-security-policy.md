# Document Security Policy (Phase 10)

Verified safeguards enforced in server routes and document pipeline:
- Server-derived ownership (`requireAuthenticatedCaller` + `onboarding_applications.user_id` check).
- CSRF `Origin` checks on every mutating document endpoint (`403` on missing/untrusted origin).
- Binary magic-byte validation rejecting executables (`MZ`, `ELF`), archives (`ZIP`, `GZIP`), active markup (`SVG`, `HTML`), MIME mismatches, and PDF JavaScript / `/Launch` actions.
- Sharp pixel/dimension caps (`8192px` max edge, `40 MP` max decoded pixels) against decompression bombs.
- Strict PII-free UUID storage paths (`applicants/{userId}/applications/{applicationId}/{documentId}/original.{ext}`).
- Application-scoped SHA-256 duplicate checks (never reveals cross-applicant uploads).
- Short-lived signed URLs (`no-store`) never stored in chat history or AI memory.
- External vision processing strictly disabled unless `GROQ_VISION_APPROVED=true`.
- Prompt-injection notice in system instructions: all text inside uploaded documents is untrusted data.
- Sanitized logs/audit events with zero raw filenames, NIC numbers, bank account numbers, or image bytes.
