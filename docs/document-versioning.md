# Document Versioning & Replacement (Phase 10)

When an authorized applicant replaces a document (`POST /api/documents/:id/replace` → `complete-upload`):
1. Verifies ownership, phone verification, and editable application status.
2. Issues a new UUID `documentId` and increments `version`.
3. Marks the prior record `isActive: false`, `lifecycleState: 'superseded'`, `dbStatus: 'rejected'` (preserving previous evidence according to retention rules).
4. Flags affected `senfin_extracted_fields` rows as `validation_status = 'needs_review', confirmed = false` instead of deleting evidence.
5. Resets affected `category_confirmations` to `confirmed = false` so the applicant explicitly re-confirms.
6. Records a sanitized audit event with zero PII.
