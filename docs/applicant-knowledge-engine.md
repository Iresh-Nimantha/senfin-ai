# Applicant knowledge engine

The server combines the existing authenticated context service and tool catalog with server/services/applicant-knowledge.ts. The owner comes from the verified session. The caller cannot supply a different applicant identifier through chat. Supabase and its row-level policies remain authoritative.

| Request | Source and disclosure |
| --- | --- |
| Profile and verification | Existing authenticated profile and verification tools. Document text cannot change authentication status. |
| Saved field or TIN | Read the current owner's draft. Return missing, review required, document evidence, unconfirmed candidate or applicant-confirmed status. Only an allowlisted occupation value may be shown in this chat path. |
| Uploaded documents | Query document types for the current application and owner, excluding rejected rows. Do not expose storage paths, original filenames or IDs. |
| Evidence and corrections | Open private review for original text, source page, conflicts, derived values, replacement or confirmed edits. |
| Progress and validation | Recompute the form and pending checks from the saved revision. Keep broker status separate. |
| Broker communication and deletion | Existing authenticated tools and private review actions manage messages, privacy previews and confirmed deletion. |

The model cannot issue SQL. The service does not promote an applicant-confirmed value to independent verification. Read failures return an unavailable message. Derived and model suggestions retain separate source labels in the draft even where the concise answer groups both as candidates.
