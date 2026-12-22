# Document Retention Policy (Phase 10)

No arbitrary numeric retention periods are fabricated as official regulatory requirements. Final schedules must be approved by Senfin compliance and legal teams.

| Asset Class | Applicant Deletion | Policy Principle |
| --- | --- | --- |
| Temporary upload intents (expired) | Auto-expirable (300s TTL) | Eligible for orphan object reconciliation |
| Failed / invalid uploads | Removed immediately on validation failure | Never left in private storage |
| Original uploaded documents | Protected after extraction / submission | Preserved per approved KYC retention |
| Processed derivatives | Bound to parent document version | Never overwrite original evidence |
| Superseded versions | Blocked from applicant delete | Retained for audit trail |
| Submitted / locked application KYC | Strictly protected | Admin/compliance retention only |
| Sanitized audit records | Append-only | No raw PII or signed URLs |
