# Document Admin Dashboard Integration Contract (Phase 10)

The separate Senfin CDS Admin Dashboard repository is not mounted in this workspace. Shared compatibility is preserved through:
- Authoritative table: `public.senfin_documents` (existing columns preserved).
- Authoritative bucket: `cds-private-documents` (legacy `cds-documents-private` untouched).
- Existing DB status values (`uploaded`, `queued`, `processing`, `processed`, `needs_review`, `rejected`) mapped deterministically from the 14 logical lifecycle states.
- Existing `document_type` constraint values (`nic_front`, `nic_back`, `bank_proof`, `selfie`, `address_proof`, `broker_requested`).
- Original classification candidate preserved alongside confirmed classification for staff review.
- Staff-only viewing must remain gated by `broker_application_assignments` and active admin permissions; applicant endpoints never expose staff privileges.
