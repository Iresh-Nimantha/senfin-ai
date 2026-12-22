# TIN Reconciliation Policy

Implemented in `/server/reconciliation/tin-validator.ts`, reusing Phase 11's `normalizeTin`:

- **Never inferred from NIC**: `inferredFromNic` is strictly `false`.
- **Pending official rule approval**: Because official CDS mandatory TIN applicability/format rules require sign-off, validated strings return `valid_format_pending_rule` and require explicit applicant confirmation.
- Compares multiple TIN values across documents and compares taxpayer name against identity legal name, raising `tin_mismatch` conflicts on disagreement.
- Never auto-confirms tax residency or FATCA/CRS declarations.
