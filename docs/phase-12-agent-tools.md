# Phase 12 Agent Tools

8 new non-duplicate native LangChain.js tools added to `/server/agent/tools/definitions.ts` (total catalog: **71** unique tools):

| Tool | Purpose | Auth Level |
|---|---|---|
| `get_reconciled_fields` | Sanitized count summary of reconciled fields | L1 owner |
| `get_suggested_defaults` | Lists eligible vs prohibited default field policy | L1 owner |
| `get_field_provenance` | Plain-language explanation of field origin | L1 owner |
| `get_cross_document_checks` | Summarizes cross-document comparison checks | L1 owner |
| `get_unconfirmed_defaults` | Count of fields awaiting explicit confirmation | L1 owner |
| `prepare_default_confirmation` | Prepares confirmation-required review card | L1 editable |
| `prepare_conflict_resolution` | Prepares masked conflict resolution actions | L1 editable |
| `get_bank_reference_status` | Reports approved bank registry seed status | L0 public |

Reused existing tools (not duplicated): `get_field_conflicts`, `get_missing_fields`, `prepare_document_replacement`.
