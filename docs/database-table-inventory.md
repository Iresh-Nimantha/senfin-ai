# Database Table Inventory & Classification

Every table below is classified pending live verification via `supabase/inspection/00_readonly_audit.sql`.

| Table Name | Classification | Role / Purpose | Notes |
| --- | --- | --- | --- |
| `profiles` | **MODIFY** (additive) | Applicant profile (`id -> auth.users.id`) | Add nullable separated identity/phone verification columns (`0003`) |
| `onboarding_applications` | **REUSE** | Authoritative application master (`user_id -> auth.users.id`) | Keep `current_stage` (`verify`/`complete`/`review`) and 8 statuses |
| `application_details` | **REUSE** | Structured JSON `answers` & `revision` control | Enforce optimistic concurrency on patches |
| `senfin_documents` | **MODIFY** (additive) | Uploaded KYC document references | Add revision, hash, verified MIME, authoritative bucket (`0006`) |
| `senfin_extracted_fields` | **MODIFY** (additive) | Field readings, confidence, source, confirmation | Add method, evidence ref, conflict flags, immutability trigger (`0006`) |
| `extraction_jobs` | **MODIFY** (additive) | Async OCR / Groq vision / text jobs | Add idempotency key, attempt counter, engine/model version (`0006`) |
| `assistant_messages` | **REUSE** | Persistent conversational messages | Verify `conversation_id`, structured parts, tool refs |
| `category_confirmations` | **REUSE** | Per-category applicant confirmations | Never bypass on submit |
| `compliance_answers` | **REUSE** | Compliance declarations | Explicit human confirmation only |
| `senfin_consents` | **REUSE** | Applicant consent records | Never auto-accepted |
| `senfin_audit_events` | **REUSE** | Immutable audit log | Append-only; revoke `UPDATE`/`DELETE` from client roles |
| `broker_companies` | **REUSE** | Broker organization directory | Read-only to applicants |
| `broker_branches` | **REUSE** | Broker branch directory | Read-only to applicants |
| `investment_advisers` | **REUSE** | Licensed investment adviser directory | Read-only to applicants |
| `broker_application_assignments` | **REUSE** | Application ↔ broker/adviser linkage | Staff-managed writes |
| `broker_messages` | **REUSE** | Applicant ↔ staff messages | Preserve shared Admin Dashboard thread |
| `broker_decision_requests` | **REUSE** | Staff/broker escalation & decisions | AI must never impersonate decisions |
| `admin_profiles` | **REUSE** | Staff profiles | Used by `senfin_is_active_staff()` |
| `admin_roles` | **REUSE** | Staff RBAC roles | Staff-only read/write |
| `admin_permissions` | **REUSE** | Staff RBAC permissions | Staff-only read/write |
| `admin_user_roles` | **REUSE** | User-to-role assignments | Strictly block applicant self-assignment |
| `admin_role_permissions` | **REUSE** | Role-to-permission matrix | Staff-only read/write |
| `senfin_conversations` | **CREATE** (`0004`) | Multi-conversation metadata per user | Supports title, rename, archive, soft-delete |
| `senfin_conversation_summaries` | **CREATE** (`0004`) | Rolling conversation summaries | Owner-only RLS |
| `senfin_memory_items` | **CREATE** (`0004`) | User-scoped non-sensitive memory | Blocks raw NIC/bank/OTP/images |
| `knowledge_sources` | **CREATE** (`0005`) | Approved RAG source registry | EN/SI/TA metadata |
| `knowledge_versions` | **CREATE** (`0005`) | Versioned approval/publish state | Applicants see `published` only |
| `knowledge_chunks` | **CREATE** (`0005`) | Text + `pgvector` embeddings + FTS | `vector(1024)` (`multilingual-e5-large`) |
| `knowledge_ingestion_jobs` | **CREATE** (`0005`) | Ingestion status tracking | Staff/service only |
| `registration_field_registry` | **CREATE** (`0007`) | Multilingual field definitions | Official vs pending requirement status |
| `senfin_notifications` | **CREATE** (`0008`) | Applicant notifications & read receipts | Complements `broker_messages` |
| `applicants` | **LEGACY** | Historical duplicate candidate | Enable RLS, deny anon, audit reads |
| `applications` | **LEGACY** | Historical duplicate candidate | Enable RLS, deny anon, audit reads |
| `documents` | **LEGACY** | Historical duplicate candidate | Enable RLS, deny anon, audit reads |
| `extracted_fields` | **LEGACY** | Historical duplicate candidate | Enable RLS, deny anon, audit reads |
| `chat_messages` / `conversations` | **REVIEW REQUIRED** | Possible legacy chat tables | Verify no Admin Dashboard usage before locking |
