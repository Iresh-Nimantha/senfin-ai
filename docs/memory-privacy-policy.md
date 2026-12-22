# Memory Privacy Policy

## Data Separation
1. **AI Conversational Memory**: Optional, non-sensitive preferences (language, response length, CDS familiarity, safe topic interests).
2. **Conversation History**: User chat threads managed under `/api/conversations`. Clearing AI memory does **not** delete chat history.
3. **Applicant Profile**: Display name, Google identity, and mobile verification status.
4. **Official KYC & Application Records**: Authoritative onboarding tables; never duplicated into general AI memory.

## Strictly Blocked Content
Both `src/lib/memory/policy.ts` and `server/memory/memory-policy.ts` reject:
- Old and new Sri Lankan NIC numbers
- Passport and TIN patterns
- Bank account and card-like sequences
- OTP codes, passwords, API keys (`gsk_`, `sk-`, `sb_secret_`), JWTs
- Base64 images / data URLs
- Raw phone numbers and emails
- PEP / FATCA / CRS compliance declarations and sensitive income figures
- Prompt-injection instructions

## User Controls
Inside **Settings → Memory & privacy**, authenticated users can toggle personalization on/off, disable automatic preference learning, switch response style & explanation level, delete individual items (adding them to `suppressed_memory_keys` so old chats do not recreate them), or clear all optional memories with explicit confirmation. Guest visitors have zero persistent personal memory.
