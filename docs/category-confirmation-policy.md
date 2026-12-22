# Category Confirmation Policy

Implemented via SHA-256 snapshot hashes in `server/workflow/requirement-resolver.ts` (`computeCategorySnapshotHash`, `findAffectedCategoriesForChange`).

- Extracted or suggested values are never silently confirmed on behalf of the applicant (`allowAutoConfirm: false`).
- Each category hash covers its field keys, applicability, presence, value state, provenance, conflict flags, and supporting document revisions.
- Material field updates or document replacements invalidate **only** the affected category confirmation and set `confirmationInvalidated: true` without disturbing unrelated confirmed categories.
