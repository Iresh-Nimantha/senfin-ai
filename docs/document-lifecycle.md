# Document Lifecycle (Phase 10)

14 logical lifecycle states mapped deterministically to the 6 existing `senfin_documents.status` values to preserve Admin Dashboard compatibility:

| Logical State | DB `status` |
| --- | --- |
| `awaiting_upload`, `uploading`, `uploaded` | `uploaded` |
| `validating`, `assessing_quality`, `classifying`, `processing` | `processing` |
| `ready_for_extraction`, `queued` | `queued` |
| `needs_confirmation`, `failed` | `needs_review` |
| `needs_replacement`, `superseded` | `rejected` |
| `processed` | `processed` |

`superseded` is terminal. Submitted/locked applications prohibit applicant deletion or replacement.
