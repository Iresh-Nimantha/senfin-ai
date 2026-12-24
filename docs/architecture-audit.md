# CDS assistant architecture audit

## Reported failure

The browser preparation form saves to senfin_applicant_drafts. The agent previously used onboarding_applications to decide whether the applicant had started. Completing preparation could therefore leave the chat context without a broker application. With live onboarding disabled, the registration tool was denied and the model could turn that denial into generic steps, including repeat document requests. The quoted response is consistent with that path. Historical tool events for that specific turn were unavailable to this audit.

The server now reads the authenticated, phone-verified applicant’s saved preparation record and computes pending answers and review checks using the same application rules as the form. Personal status, continuation, review and restart requests use a deterministic reply when saved state exists. The model receives counts only. Existing broker status is reported separately. A failed draft read produces a retry instruction. Registration cards open the saved form when preparation exists. If a previous turn already produced generic advice, it remains visible as conversation history.

## Component and data-flow review

| Area | Finding |
| --- | --- |
| Authentication and applicant profile | Supabase Auth validates the caller. Applicant profile hydration has a separate fallback path. Live Google and SMS flows were outside the execution checks for this audit. |
| Draft and broker application | Preparation uses a Supabase owner-scoped draft with revision checks. The broker workflow uses onboarding_applications and application_details. The developer configuration has live onboarding disabled and document uploads disabled. The older questionnaire confirmation code still has a different save RPC contract from the broker integration. |
| Documents and extraction | Browser processing uses PDF text and Tesseract. Earlier local QA with supplied documents found usable bank fields and a NIC town spelling error. Private durable document jobs, biometric checks and live storage were outside this audit. |
| Chat and tools | The catalog contains 145 tools. Groq binds at most 48 of the authorized, ranked tools per turn. The executor validates input and applies authorization again. The audited changes exclude gate-denied tools from binding and use the same active-application ranking as the workflow. The tool timeout rejects a result when time expires. It cancels underlying work only where the operation carries an abort signal. |
| Streaming and history | Express emits SSE for model, tool and response events. HTTP cancellation now tracks the response lifecycle. Verified progress replies use the existing conversation persistence service. History and optional memory are separate from authoritative draft state. |
| Retrieval | Chat previously searched bundled reference snippets. Code for pgvector and a Gemini embedding client existed separately. Read-only database metadata returned no knowledge_chunks, knowledge_versions or match_published_knowledge function. The embedding provider and key are unset. Signed-in chat now tries the published keyword RPC when available, filters out zero-score results and otherwise labels the response as bundled reference retrieval. No semantic retrieval is active in the connected environment. |
| Reconciliation and privacy | Legacy questionnaire drafts, reconciliation and deletion confirmation plans still use process-local maps. Restart and multiple replicas can affect continuity. The previous legacy anonymous-grant finding remains open. This audit did not change database privileges or execute a production write. |

## Release priorities

1. Validate broker save and reload against a dedicated test account and reconcile the old questionnaire RPC contract. Keep local preparation and broker progress visible as separate states until migration to a single authoritative workflow is complete.
2. Deploy and seed the knowledge index in an approved environment. Evaluate answer relevance, citations, version filtering and retrieval in English, Sinhala and Tamil before relying on it for guidance. Configure query embeddings only under the approved processing policy.
3. Move state that must survive restarts out of process memory. Verify authorization for every data mutation in a two-user staging test, including broker and applicant boundaries. Review legacy grants before release.
4. Exercise live Groq tool selection and cancellation against synthetic user state. Confirm that completed drafts, mismatched documents, expired sessions and official submission each produce the correct next action.

The current implementation supports assisted application preparation. This audit covers architecture and selected regressions. Production Groq responses, real account state, production RLS enforcement and deployed semantic retrieval were outside the verified scope.


## Bank lookup, existing accounts and stages

- The public lookup uses the 13 November 2026 LankaPay Bank and Branch NEW sheets. The local snapshot contains 66 institutions and 4,119 branch entries. It stores bank codes, branch codes and names. The lookup uses unique matches, preserves leading zeros and leaves ambiguous names for review. This source can identify public routing codes. Account type still comes from the applicant or an explicit label on the banking document. [LankaPay branch directory](https://www.lankapay.net/upload/documents/LPPL_BankBranchDirectory_AllProducts_20261113.xlsx)
- Under the CDS Client Accounts rules, individuals can have accounts through different Depository Participants. The intake distinguishes the same participant, a different participant and an unknown participant. A known application with this service is resumed. An existing CDS account outside the service still needs the applicant or participant to confirm it. [CDS Client Accounts rules](https://www.cds.lk/wp-content/uploads/2025/07/Section-3-Client-Accounts-Jul2025.pdf#page=3)
- Application stages now derive from the saved draft’s extraction evidence, applicable answers, confirmation status and unresolved review checks. Broker status remains a separate record.
