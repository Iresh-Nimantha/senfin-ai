# Agent Tool Registry (144 Native Tools)

Generated directly from `server/agent/tools/definitions.ts` and exposed to Groq via `server/agent/tool-registry.ts` using strict Zod v4 schemas converted to OpenAI JSON Schema via `z.toJSONSchema()`.

## Access-Level Summary

- **L0 (Guest / Public):** 25 tools
- **L1 (Google Authenticated):** 86 tools
- **L2 (Phone Verified):** 33 tools
- **Staff-only tools exposed to applicants:** 0
- **Total unique registered tools:** 144

## Registered Tools

| # | Tool Name | Level | Staff Only | Description |
|---|-----------|-------|------------|-------------|
| 1 | `get_user_profile` | L1 | no | Retrieve the authenticated applicant’s permitted non-sensitive profile summary. |
| 2 | `get_verification_status` | L0 | no | Retrieve trusted Google authentication and Sri Lankan mobile OTP verification status. |
| 3 | `get_user_preferences` | L1 | no | Retrieve the applicant’s preferred interface language and onboarding communication preferences. |
| 4 | `get_allowed_actions` | L0 | no | Return the onboarding actions currently permitted by server authorization. |
| 5 | `get_next_action` | L0 | no | Determine the next valid onboarding action from authoritative application and verification state. |
| 6 | `prepare_phone_verification` | L1 | no | Return the authorized phone verification UI card specification. Never generates OTPs or verifies numbers. |
| 7 | `get_application` | L1 | no | Retrieve the authenticated user’s current onboarding application summary. |
| 8 | `get_application_status` | L1 | no | Retrieve actual application status, stage, and update timestamp from onboarding_applications. |
| 9 | `get_application_details` | L2 | no | Retrieve minimized non-sensitive registration section keys completed in application_details. |
| 10 | `get_registration_progress` | L0 | no | Map authoritative application state into the five-stage Senfin onboarding UI. |
| 11 | `get_registration_requirements` | L0 | no | Retrieve approved/reference Sri Lankan CDS registration categories and requirements. |
| 12 | `get_missing_fields` | L1 | no | Identify required onboarding categories that remain incomplete for the current application. |
| 13 | `get_confirmed_fields` | L1 | no | Retrieve confirmed category keys from category_confirmations for the active application. |
| 14 | `get_submission_readiness` | L1 | no | Evaluate deterministic submission blockers from authoritative verification, document, and confirmation state. |
| 15 | `prepare_registration_start` | L2 | no | Prepare a registration initiation action requiring user verification and authorization. Never auto-creates an application. |
| 16 | `get_required_documents` | L0 | no | Return standard required KYC document types for an individual Sri Lankan CDS account. |
| 17 | `get_uploaded_documents` | L1 | no | Retrieve document types uploaded for the authenticated applicant’s active application. |
| 18 | `get_document_status` | L1 | no | Retrieve upload status for documents in senfin_documents. |
| 19 | `get_extraction_status` | L1 | no | Retrieve latest OCR/extraction job status from extraction_jobs. |
| 20 | `get_extracted_fields` | L2 | no | Check extracted field summary without fabricating OCR values or exposing raw PII. |
| 21 | `get_field_conflicts` | L2 | no | Check unresolved extraction conflicts across uploaded documents. |
| 22 | `prepare_document_upload` | L2 | no | Prepare a gated document upload UI card. Never bypasses upload security gates. |
| 23 | `prepare_document_retry` | L2 | no | Prepare a retry action for a failed extraction job (not yet available prior to OCR phase). |
| 24 | `prepare_field_update` | L2 | no | Prepare a confirmation-gated field update request without modifying confirmed records automatically. |
| 25 | `prepare_category_confirmation` | L2 | no | Prepare an explicit category confirmation action for the applicant. |
| 26 | `get_broker_information` | L0 | no | Read active broker companies from the shared Supabase broker_companies table. |
| 27 | `get_assigned_adviser` | L1 | no | Retrieve the assigned investment adviser for the authenticated applicant’s active application. |
| 28 | `get_notifications` | L1 | no | Read unread applicant notifications (returns schema_pending until senfin_notifications table is approved). |
| 29 | `get_staff_messages` | L1 | no | Read actual staff messages linked to the applicant’s active application from broker_messages. |
| 30 | `get_correction_requests` | L1 | no | Read pending broker clarification or correction requests from broker_decision_requests. |
| 31 | `prepare_staff_reply` | L2 | no | Prepare a reply draft for Senfin staff. Never sends a message automatically without deliberate user confirmation. |
| 32 | `search_cds_knowledge` | L0 | no | Search approved reference knowledge about Sri Lankan CDS accounts, CSE trading, and onboarding. |
| 33 | `search_senfin_knowledge` | L0 | no | Search approved reference information about Senfin onboarding workflows and support. |
| 34 | `search_registration_requirements` | L0 | no | Search reference Sri Lankan CDS registration requirements and document preparation rules. |
| 35 | `get_recent_conversation_context` | L0 | no | Retrieve recent authorized messages in the current conversation. |
| 36 | `search_my_conversations` | L1 | no | Search the authenticated user’s own previous conversations by topic keyword. |
| 37 | `get_conversation_summary` | L1 | no | Return the latest privacy-safe summary for the current conversation. |
| 38 | `retrieve_user_memory` | L1 | no | Retrieve approved non-sensitive user preferences and safe continuity memories. |
| 39 | `get_pending_task` | L1 | no | Check the applicant’s current revalidated pending onboarding task. |
| 40 | `get_personalized_suggestions` | L0 | no | Return context-aware, non-sensitive follow-up suggestions for the current user. |
| 41 | `prepare_memory_update` | L1 | no | Validate and prepare a non-sensitive preference memory update requiring user confirmation. |
| 42 | `prepare_preference_update` | L1 | no | Prepare a safe preference update (language, concise/detailed style, or personalization toggle). |
| 43 | `prepare_memory_deletion` | L1 | no | Prepare a memory deletion confirmation pointing the user to Settings → Memory & privacy. |
| 44 | `get_registration_state` | L0 | no | Evaluate the full deterministic CDS registration workflow snapshot including active UI stage, DB stage, progress, and blockers. |
| 45 | `get_missing_documents` | L1 | no | Return required or conditional documents that have not yet been uploaded for the active CDS registration. |
| 46 | `get_required_fields` | L0 | no | Return the version-controlled CDS registration field definitions with applicability status (required, optional, pending approval). |
| 47 | `get_unconfirmed_categories` | L1 | no | Return registration categories that still require explicit applicant confirmation or reconfirmation. |
| 48 | `get_pending_registration_tasks` | L0 | no | Return prioritized deterministic registration tasks including parallel tasks and blocked future-phase gates. |
| 49 | `prepare_registration_resume` | L1 | no | Restore and summarize the active authorized application stage without creating a duplicate draft. |
| 50 | `prepare_category_review` | L1 | no | Prepare a CategoryConfirmationCard view for a registration category without silently confirming it. |
| 51 | `prepare_application_review` | L1 | no | Prepare an honest ApplicationSummaryCard and SubmissionReadinessCard without enabling Phase 15 submission prematurely. |
| 52 | `get_document_quality` | L1 | no | Return sanitized measured quality status and retake recommendations for uploaded documents without exposing raw image bytes. |
| 53 | `get_document_classification` | L1 | no | Return sanitized document classification state and whether applicant confirmation is required. |
| 54 | `get_document_processing_status` | L1 | no | Return current document preparation and background job status without claiming Phase 11 OCR extraction is complete. |
| 55 | `prepare_document_replacement` | L2 | no | Prepare an authorized versioned document replacement action preserving previous evidence according to retention rules. |
| 56 | `prepare_document_classification_confirmation` | L1 | no | Prepare explicit applicant confirmation when a document classification is ambiguous or mismatched. |
| 57 | `get_document_extraction_results` | L1 | no | Return minimized extraction completion status and field count summary for a document without exposing raw OCR text or unmasked identifiers. |
| 58 | `get_extraction_candidates` | L1 | no | Return sanitized candidate counts and agreement status per field without exposing unmasked NIC, TIN, or bank account digits. |
| 59 | `get_field_evidence` | L1 | no | Return guidance and provenance availability for inspecting field evidence in the protected evidence viewer. |
| 60 | `get_unreadable_fields` | L1 | no | Return whether any document fields could not be read reliably and recommend clearer capture or manual review. |
| 61 | `get_extraction_warnings` | L1 | no | Return non-sensitive extraction warnings such as scanned PDFs, disabled external vision, or ambiguous date formats. |
| 62 | `prepare_extraction_retry` | L1 | no | Prepare an authorized retry action for a retryable failed extraction job. |
| 63 | `prepare_extracted_field_review` | L1 | no | Render the protected applicant review UI for extracted fields without placing unmasked identifiers into chat history. |
| 64 | `get_reconciled_fields` | L1 | no | Return sanitized status summary of reconciled registration fields without exposing raw sensitive identifiers in chat. |
| 65 | `get_suggested_defaults` | L1 | no | Describe which safe registration fields can be suggested from documents or verified account data (excluding compliance/financial declarations). |
| 66 | `get_field_provenance` | L1 | no | Explain where a registration field value came from in plain language without revealing sensitive raw numbers. |
| 67 | `get_cross_document_checks` | L1 | no | Summarize cross-document validation checks performed across NIC, proof of address, bank document, and TIN evidence. |
| 68 | `get_unconfirmed_defaults` | L1 | no | Return count of suggested or derived fields still awaiting explicit applicant confirmation. |
| 69 | `prepare_default_confirmation` | L1 | no | Prepare explicit applicant confirmation review for safe suggested defaults without auto-confirming or inventing compliance answers. |
| 70 | `prepare_conflict_resolution` | L1 | no | Prepare explicit conflict resolution UI displaying masked values so the applicant can choose, correct, replace a document, or request staff review. |
| 71 | `get_bank_reference_status` | L0 | no | Check whether the official approved Sri Lankan bank and branch reference directory is loaded or pending import. |
| 72 | `get_questionnaire` | L1 | no | Retrieve a sanitized adaptive questionnaire schema summary for the active application or category without exposing raw sensitive values. |
| 73 | `get_active_questionnaire` | L1 | no | Retrieve the applicant’s currently active unfinished questionnaire sections. |
| 74 | `get_missing_information` | L1 | no | List missing required, suggested-unconfirmed, conflicting, and unknown conditional registration items. |
| 75 | `get_required_questions` | L0 | no | Return required questionnaire field keys and confirmation rules based on deterministic policy. |
| 76 | `get_conditional_questions` | L0 | no | Explain which conditional follow-up questions depend on correspondence address, bank selection, employment status, tax residency, or PEP answers. |
| 77 | `get_question_dependencies` | L0 | no | Return field dependency and cascading invalidation rules (e.g., changing bank invalidates branch). |
| 78 | `get_questionnaire_progress` | L1 | no | Return authoritative questionnaire progress metrics based on required confirmed fields rather than chat message count. |
| 79 | `get_questionnaire_draft` | L1 | no | Check whether a server-saved questionnaire draft exists without exposing sensitive KYC field values. |
| 80 | `get_allowed_question_options` | L0 | no | Return approved baseline options for a questionnaire field (never fabricating official bank codes or income bands). |
| 81 | `get_field_help` | L0 | no | Provide plain-language educational help about a questionnaire field such as TIN, PEP, or bank branch without altering legal wording. |
| 82 | `get_category_collection_status` | L1 | no | Return per-category questionnaire collection status across identity, contact, address, banking, employment, financial, tax, compliance, and consent. |
| 83 | `prepare_questionnaire_answers` | L1 | no | Prepare validated questionnaire answer candidates requiring explicit applicant confirmation before saving. Never auto-persists model output. |
| 84 | `prepare_answer_correction` | L1 | no | Prepare an applicant-requested correction to a previously entered or confirmed field with stale confirmation invalidation warnings. |
| 85 | `prepare_questionnaire_resume` | L1 | no | Prepare resumption of the active questionnaire after an interruption, revalidating rules version and revision. |
| 86 | `get_validation_summary` | L1 | no | Return sanitized deterministic validation counts and rule version metadata for the active application. |
| 87 | `get_validation_results` | L1 | no | List sanitized validation outcomes grouped by category without revealing raw NIC, TIN, or bank account numbers. |
| 88 | `get_blocking_issues` | L1 | no | Identify blocking validation issues preventing category confirmation or final review readiness. |
| 89 | `get_validation_warnings` | L1 | no | Retrieve non-blocking warnings such as recommended NIC back upload or NIC/DOB year mismatch checks. |
| 90 | `get_pending_validations` | L1 | no | List pending checks awaiting background OCR jobs or unconfirmed external regulatory rules (bank seed, TIN, legal wording). |
| 91 | `get_category_validation_status` | L1 | no | Return validation and confirmation eligibility status for a specific onboarding category. |
| 92 | `get_category_confirmation_status` | L1 | no | Check snapshot-backed confirmation state across required categories without exposing sensitive values. |
| 93 | `get_confirmation_requirements` | L0 | no | Explain prerequisites required before a category confirmation snapshot can be sealed. |
| 94 | `get_application_readiness` | L1 | no | Evaluate authoritative Phase 14 application readiness state without auto-accepting consent or claiming CDS submission. |
| 95 | `get_next_resolution_action` | L1 | no | Return the single highest-priority deterministic action to unblock the application. |
| 96 | `prepare_field_correction` | L1 | no | Prepare an explicit applicant-confirmed field correction card to resolve a validation issue without auto-overwriting. |
| 97 | `prepare_revalidation` | L1 | no | Prepare an explicit full or incremental validation re-run after applicant edits or document processing. |
| 98 | `get_application_summary` | L1 | no | Retrieve sanitized application summary metadata (status, counts, pending categories/consents, broker summary) without exposing raw sensitive KYC identifiers. |
| 99 | `get_final_review_status` | L1 | no | Check current final review status, invalidated categories, and pending consent or staff review requirements. |
| 100 | `get_required_consents` | L0 | no | List applicable mandatory, conditional, and optional legal agreements along with version and approval status. |
| 101 | `get_consent_details` | L0 | no | Retrieve version metadata, approval status, and official/preview text for a specific consent key. |
| 102 | `get_consent_status` | L1 | no | Check whether mandatory agreements have been explicitly accepted and whether any consent was invalidated by edits. |
| 103 | `get_submission_status` | L1 | no | Check authoritative internal submission status, handover queue delivery status, and external CDS integration boundary. |
| 104 | `get_submission_receipt` | L1 | no | Retrieve the committed internal submission receipt metadata for an already submitted application (never fabricates a receipt before commit). |
| 105 | `prepare_final_review` | L1 | no | Prepare an interactive final review panel showing all applicable categories, active documents, validation checks, and consents. |
| 106 | `prepare_category_edit` | L1 | no | Prepare a permitted pre-submission category edit action; rejects edits after submission and warns that bound confirmations/consents will invalidate. |
| 107 | `prepare_consent_review` | L1 | no | Prepare the explicit digital consent review card; never accepts agreements automatically or treats chat text as legal consent. |
| 108 | `prepare_application_submission` | L2 | no | Prepare the final review and explicit submission confirmation flow. NEVER submits the application directly from a conversational turn. |
| 109 | `get_broker_branch` | L1 | no | Retrieve the applicant’s assigned Senfin broker branch details without fabricating branch assignments. |
| 110 | `get_application_updates` | L1 | no | Retrieve recent authorized application status and broker event updates for the active application. |
| 111 | `get_unread_notification_count` | L1 | no | Retrieve the authoritative unread notification count for the authenticated applicant. |
| 112 | `get_unread_message_count` | L1 | no | Retrieve the authoritative unread broker message count scoped to the authenticated applicant. |
| 113 | `get_broker_messages` | L1 | no | Retrieve paginated authorized broker messages for the applicant’s application (never fabricates staff messages). |
| 114 | `get_latest_broker_message` | L1 | no | Retrieve the most recent authorized human broker or adviser message for the applicant’s application. |
| 115 | `get_broker_message_details` | L1 | no | Retrieve details and related replies for a specific authorized broker message (wrapped as untrusted data before AI explanation). |
| 116 | `get_pending_broker_requests` | L1 | no | Retrieve pending broker information, document, or formal correction requests without upgrading informal messages to formal requests. |
| 117 | `get_available_contact_actions` | L0 | no | Return the permitted broker contact actions derived from actual authentication, application, and adviser assignment state. |
| 118 | `get_notification_preferences` | L1 | no | Retrieve applicant notification channel preferences, keeping unconfigured external channels disabled. |
| 119 | `prepare_broker_reply` | L1 | no | Prepare an editable reply draft for applicant review. NEVER sends a message automatically without an explicit applicant Send click. |
| 120 | `prepare_message_read` | L1 | no | Prepare a read-receipt update for an inbound broker message (cannot modify staff read receipts on applicant messages). |
| 121 | `prepare_notification_read` | L1 | no | Prepare marking an applicant notification as read without deleting audit records. |
| 122 | `prepare_notification_preference_update` | L1 | no | Prepare an applicant notification preference update; refuses to disable mandatory in-app notifications or enable unconfigured external providers. |
| 123 | `get_active_correction_requests` | L2 | no | Retrieve active formal broker correction requests for the authenticated applicant. |
| 124 | `get_correction_request_details` | L2 | no | Retrieve details for a specific formal broker correction request. |
| 125 | `get_correction_items` | L2 | no | Retrieve prioritized structured correction items for the active application. |
| 126 | `get_correction_progress` | L2 | no | Retrieve applicant-side correction completion progress separately from broker acceptance. |
| 127 | `get_correction_scope` | L2 | no | Retrieve the authorized targeted editing scope for the active correction request. |
| 128 | `get_editable_correction_fields` | L2 | no | List only the field keys authorized for editing under the current correction request. |
| 129 | `get_required_replacement_documents` | L2 | no | List document types authorized for replacement or additional upload during correction. |
| 130 | `get_correction_document_status` | L2 | no | Check processing status of replacement documents inside the active correction working revision. |
| 131 | `get_correction_field_conflicts` | L2 | no | Check for overlapping or conflicting broker correction instructions across requests. |
| 132 | `get_correction_differences` | L2 | no | Summarize masked before-and-after differences between original submission and working revision. |
| 133 | `get_correction_validation_results` | L2 | no | Retrieve incremental validation status for the active correction working revision. |
| 134 | `get_correction_confirmation_requirements` | L2 | no | Retrieve which categories require selective reconfirmation after corrections. |
| 135 | `get_correction_consent_requirements` | L2 | no | Evaluate whether digital consents must be renewed before resubmission. |
| 136 | `get_correction_readiness` | L2 | no | Check whether the application is ready for resubmission. |
| 137 | `get_resubmission_history` | L2 | no | Retrieve submission version history (v1 original, v2+ resubmissions). |
| 138 | `get_resubmission_status` | L2 | no | Check whether the latest correction resubmission has already been committed. |
| 139 | `prepare_correction_start` | L2 | no | Prepare starting or resuming a targeted correction session without altering the original submission. |
| 140 | `prepare_correction_field_update` | L2 | no | Prepare a targeted field update prompt; does not mutate data directly. |
| 141 | `prepare_correction_document_upload` | L2 | no | Prepare an authorized replacement or additional document upload without overwriting the original document. |
| 142 | `prepare_correction_clarification` | L2 | no | Prepare an applicant clarification draft linked to a correction item; never sends automatically. |
| 143 | `prepare_correction_reconfirmation` | L2 | no | Prepare selective category reconfirmation for modified categories only. |
| 144 | `prepare_resubmission` | L2 | no | Prepare final correction review and resubmission; NEVER auto-submits or approves. |
