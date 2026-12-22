# Protected-Action Authorization Matrix

Implemented in `server/auth/verification-guard.ts` (`evaluateProtectedAction`). All checks run strictly on the server against verified Supabase session state and authoritative database records.

| Action | Guest (L0) | Google Only (L1) | Verified Mobile (L2+) | Wrong Owner | Submitted / Locked | Security Gate Off |
| --- | --- | --- | --- | --- | --- | --- |
| `ask_public_questions` | `200` Allow | `200` Allow | `200` Allow | `200` Allow | `200` Allow | `200` Allow |
| `access_own_conversations` | `401` | `200` Allow | `200` Allow | N/A | `200` Allow | `200` Allow |
| `access_profile` | `401` | `200` Allow | `200` Allow | N/A | `200` Allow | `200` Allow |
| `start_registration` | `401` | `403 PHONE_VERIFICATION_REQUIRED` | `200` Allow | N/A | N/A | `403 SECURITY_GATE_ACTIVE` |
| `communicate_with_staff` | `401` | `403 PHONE_VERIFICATION_REQUIRED` | `200` Allow | `403` | `200` Allow | `200` Allow |
| `upload_private_documents` | `401` | `403 PHONE_VERIFICATION_REQUIRED` | `200` Allow | `403` | `409 APPLICATION_LOCKED` | `403 UPLOAD_SECURITY_GATE_ACTIVE` |
| `run_document_extraction` | `401` | `403 PHONE_VERIFICATION_REQUIRED` | `200` Allow | `403` | `409 APPLICATION_LOCKED` | `403 UPLOAD_SECURITY_GATE_ACTIVE` |
| `confirm_registration_fields` | `401` | `403 PHONE_VERIFICATION_REQUIRED` | `200` Allow | `403` | `409 APPLICATION_LOCKED` | `403 SECURITY_GATE_ACTIVE` |
| `submit_application` | `401` | `403 PHONE_VERIFICATION_REQUIRED` | `200` Allow | `403` | `409 APPLICATION_LOCKED` | `403 SECURITY_GATE_ACTIVE` |

`POST /api/documents/upload` in `server.ts` enforces `evaluateProtectedAction('upload_private_documents', ...)` before accepting any upload.
