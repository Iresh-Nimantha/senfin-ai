# Document Requirements Registry (`2026.09.1`)

Defined in `server/workflow/document-registry.ts` with canonical-to-DB alias mapping in `server/workflow/types.ts`.

| Document Type | Category | Default Rule | Schema Status |
|---|---|---|---|
| `nic_front` | identity | Required | Existing |
| `nic_back` | identity | Required unless `identity_document_kind === 'passport'` | Existing |
| `bank_proof` | banking | Required | Existing |
| `address_proof` | address | Required when `address_differs_from_nic`, `nic_back` quality issue, or broker request | Existing |
| `selfie` | verification | `pending_rule_approval` unless requested by broker | Existing |
| `tin_evidence` | tax | `pending_rule_approval` unless requested by broker | Requires schema verification |
| `broker_requested` | broker | Required only on authorized broker decision request | Existing |

Document uploads are orchestrated in Phase 09; the full secure upload pipeline completes in Phase 10.
