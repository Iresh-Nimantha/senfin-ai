# Conversational Onboarding Flow (Phase 19)

Senfin AI manages regulatory complexity behind the scenes so applicants experience **one continuous, natural conversation** rather than navigating forms, tabs, or status panels.

## Persona v1.1.0 (`server/agent/persona.ts`)
- Warm, calm, concise, plain-spoken tone across English (`en`), Sinhala (`si`), and Tamil (`ta`).
- Explicit **Plain-Language Rule** forbidding disclosure of internal system terms: `OCR engine`, `Tesseract`, `VLM`, `RLS`, `RPC`, `pgvector`, `Redis`, `embeddings`, `snapshot hashes`, `validation rule IDs`, internal tool names, database tables, SQL schemas, migrations, LLM/model names, extraction confidence scores, or raw API error codes.
- Zero fabricated personal data, NICs, bank accounts, OTPs, receipts, or verification states.

## End-to-End Conversational Journey
1. **Welcome & Exploration (Guest)**: Ask anything about investing on the CSE, CDS requirements, or Senfin. Guests have a real enforced 3-message preview limit with no fake unread notification badges.
2. **Sign In & Contact Verification (`Step 1 of 5: Verify`)**: Sign in via Google OAuth and verify a Sri Lankan (`+94`) mobile number via SMS OTP (when live auth and SMS providers are configured).
3. **Inline Document Collection (`Step 2 of 5: Documents`)**: Upload NIC/passport, bank proof, and optional address proof directly in chat, with plain-language retake guidance when images are unclear.
4. **Extraction & Confirmation (`Step 3 of 5: Analyze`)**: Present extracted details and deterministic NIC format checks clearly so the applicant confirms or edits instead of retyping everything.
5. **Adaptive Missing Details & Declarations (`Step 4 of 5: Complete`)**: Ask only genuinely missing, conflicting, or mandatory regulated declarations (PEP, FATCA, tax residency, TIN, income band).
6. **Final Review, Consent & Submission (`Step 5 of 5: Review`)**: Show a calm summary, obtain explicit legal checkbox acceptance, and preserve human review plus the required **WhatsApp video call** identity check.
7. **Post-Submission Updates & Targeted Corrections**: Deliver broker messages, status updates, and field/document-specific correction requests conversationally without restarting registration.
