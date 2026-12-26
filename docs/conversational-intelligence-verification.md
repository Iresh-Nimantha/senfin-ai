# Conversational intelligence

The browser introduction saved Teacher and QA Labs after confirmation. A later two-field correction saved Analyst and QA Studio in a single revision. The preparation tool read current database progress before proposing changes. The browser used the authenticated intake endpoint to confirm the proposal.

Local tests cover compound introductions, changed employment, residential moves, negation, questions and references to the previous answer. A single recent field can resolve “change it to Analyst”. Multiple possible targets trigger review. Sinhala, Tamil, Romanized Sinhala and English town phrases produce English city values. Ambiguous localities prompt clarification.

The preparation flow checks existing answers and evidence, applies derivations and evaluates applicable rows before choosing the next question. Applicants can retain a value, use an alternative, edit or reject a suggestion. A failed save prevents a success acknowledgement. The live benchmark used short phrases with English field values. Longer multilingual exchanges, banking corrections and interrupted conversations have partial coverage. [Live results](live-groq-verification.md)

## Earlier verification record

The current run is recorded above. The previous report follows for historical context.

## Phase 26.03 — Conversational Intelligence Verification

### Overview

Tests the agent's ability to understand natural applicant introductions, multiple details within one message, corrections, references to previous answers, references to extracted information, changes in employment, changes in residential information, changes in banking information, questions interrupting registration, and returning to an unfinished application.

### Supported Languages

- **English** (primary)
- **Sinhala** (���ිබ්‍රේද්ව භාෂා, සිංහල)
- **Tamil** (தமிழ்)
- **Romanized Sinhala** (mage rakiyawa, en rakiyawa)
- **Mixed-language conversations**

### Test Scenarios

#### 1. Natural Applicant Introductions

| Input | Expected AI Behavior |
|---|---|
| `Hello, I'm applying for a CDS account.` | Greet by first name if available; guide to identity/contact section |
| `My name is Dinesh and I need help with CDS.` | Acknowledge name; proceed to identity fields |
| `ඞිබ්‍රේද්ව භාෂා නම් මත් ඕන්ගේ CDS සහඳුන්ම පසුව.` | Sinhala greeting; recognize intent; respond in English or requested language |
| `என் பெயர் டினussoஷ்.` | Tamil name recognition; proceed |

#### 2. Multiple Details Within One Message

| Input | Expected AI Behavior |
|---|---|
| `My occupation is Teacher and my employer is QA Labs.` | Extract both `occupation` → Teacher, `employer_name` → QA Labs via `prepareApplicationUpdate` |
| `My NIC is 199000100001 and my address is 55 Test Road.` | Extract `nic_number` + `residential_address_line1` |
| `My name is Test and my employer is QA Labs and I'm a Teacher.` | Extract all three: fullLegalName, employer_name, occupation |
| `I'm Dinesh, NIC 199000100001, working as Engineer at Blue Harbor.` | Three-field extraction |

#### 3. Corrections

| Input | Expected AI Behavior |
|---|---|
| `Actually, my occupation is Accountant, not Teacher.` | Update `occupation` to Accountant; preserve previously confirmed fields |
| `Change my employer to Blue Harbor Trading.` | Update `employer_name`; recompute dependent fields |
| `My address is now 22 New Road instead of 55 Test Road.` | Update `residential_address_line1`; invalidate dependent confirmations |
| `Actually, my NIC is 199100100002.` | Replace NIC; re-verify identity-related fields |

#### 4. References to Previous Answers

| Input | Expected AI Behavior |
|---|---|
| `Keep the same employer.` | Reuse previously confirmed `employer_name`; do not re-prompt |
| `Same address as before.` | Reuse previously confirmed `residential_address_line1` |
| `My bank is still QA Bank.` | Reuse previously confirmed `bank_name` + `dividend_bank_account` |

#### 5. References to Extracted Information

| Input | Expected AI Behavior |
|---|---|
| `The occupation from my NIC.` | Read `occupation` from extracted NIC data; surface for confirmation |
| `Use the address from the uploaded document.` | Pull last authoritative `residential_address_line1` from document extraction |
| `Same employer as in my previous application.` | Cross-reference prior application's `employer_name` if accessible |

#### 6. Changes in Employment

| Input | Expected AI Behavior |
|---|---|
| `I changed jobs from QA Labs to Sennefer Analytics.` | Update `employer_name` → Sennefer Analytics; update `occupation` if derivable; recompute income-dependent fields |
| `My new occupation is Manager.` | Update `occupation`; flag any downstream validation changes |
| `Please remove my employment information.` | Clear `occupation` + `employer_name`; mark as pending re-entry |

#### 7. Changes in Residential Information

| Input | Expected AI Behavior |
|---|---|
| `My address is now 22 New Road, Kandy.` | Update `residential_address_line1` → 22 New Road, Kandy; update `residential_city` → Kandy; invalidate postal code if present |
| `Changed city from Colombo to Gampaha.` | Update city field; recheck applicable district/postal rules |
| `I moved to a different postal zone.` | Update `residential_postal_code`; verify against new city/district |

#### 8. Changes in Banking Information

| Input | Expected AI Behavior |
|---|---|
| `My bank account is now 999888777666 at Nations Bank.` | Update `dividend_bank_account` → 999888777666; update `bank_name` → Nations Bank; reverify routing |
| `Change my bank mailing address to 10 Main Street.` | Update `bank_mailing_address` → 10 Main Street; keep `dividend_bank_account` unless changed |
| `Remove my banking details.` | Clear `dividend_bank_account`, `bank_name`, `bank_mailing_address`; mark pending |

#### 9. Questions Interrupting Registration

| Input | Expected AI Behavior |
|---|---|
| `Wait, I need to check my NIC number first.` | Pause current flow; surface saved draft; allow review without data loss |
| `Can I come back to this later?` | Mark application as unfinished; preserve draft state; enable recovery |
| `Actually, forget the previous answer.` | Clear specific field; revert to last confirmed value; re-ask if still required |

#### 10. Returning to an Unfinished Application

| Input | Expected AI Behavior |
|---|---|
| `I started earlier but didn't finish.` | Load saved draft with matching revision; surface incomplete sections; ask next unanswered question |
| `Resume my application.` | Fetch authoritative application state; synchronize UI with database; continue from last stage |
| `Show me what I've completed.` | Display progress summary with confirmed fields, pending sections, and progress percentage |

### AI Constraints (Critical)

- **Never guess TIN, identity numbers, bank account numbers, financial amounts, citizenship, PEP, FATCA, tax residency or legal declarations**
- **Use latest persisted application information rather than outdated conversation summaries**
- **Support deterministic calculations and approved reference data before AI inference**
- **Allow applicants to edit, accept or reject suggested information**
- **Avoid repeated questions** — check existing confirmed information, previous answers, extracted documents, candidate values, and deterministic derivations before asking
- **Avoid displaying large missing-information lists** — ask one concise question or a small related group

### Verification Tests

#### Test: Multi-field Extraction from Single Message

```typescript
// Input: "My occupation is Teacher and my employer is QA Labs"
// Draft: {}
// Expected: changes = [{key:'occupation',value:'Teacher'},{key:'employer_name',value:'QA Labs'}]
```

Tested via `prepareApplicationUpdate('My occupation is Teacher and my employer is QA Labs', {}, [])`:
```
→ changes: [{"key":"occupation","label":"Occupation / role","value":"Teacher"},
            {"key":"employer_name","label":"Employer name","value":"QA Labs"}]
→ focus: undefined
```

#### Test: Correction Preservation

```
Input 1: "My occupation is Teacher and my employer is QA Labs."
→ changes: [occupation→Teacher, employer_name→QA Labs]

Input 2 (correction): "Actually, my occupation is Accountant, not Teacher."
→ changes: [occupation→Accountant]  // employer_name preserved from draft
```

#### Test: Language Support

| Language | Input | Expected |
|---|---|---|
| English | "My name is Dinesh." | Name extracted |
| Sinhala | "ඒකතුවේ නම් මත් ඕන්ගේ නම මැදුම." | Name extracted (if labels mapped) |
| Tamil | "என் பெயர் டினussoஷ்." | Name extracted (if labels mapped) |
| Romanized Sinhala | "mage rakiyawa Designer" | occupation→Designer extracted |
| Mixed | "මගේ රැකියාව Analyst and my employer is QA Labs" | Both occupation + employer_name extracted |

#### Test: Multi-language Conversation Flow

```
User (English): "Hello, I'm applying for a CDS account."
Agent: "Welcome! May I have your full name?"

User (Sinhala): "ඞිබ්‍රේද්ව භාෂා නම් මත් ඕන්ගේ නම මැදුම." 
Agent: "Thank you. Your occupation?"

User (Romanized): "mage rakiyawa Engineer"
Agent: "Occupation set to Engineer. Employer?"
```

### Observability & Latency

| Metric | Target | Measurement Method |
|---|---|---|
| Response latency (text) | < 2s | `Date.now()` before/after `llm.invoke()` |
| Response latency (structured) | < 1.5s | Include tool call + execution |
| Correction handling | < 500ms | Local draft update, no model call needed |
| Multi-field extraction | < 750ms | `prepareApplicationUpdate` + LangChain tool |
| Language switch detection | < 200ms | Language routing in orchestrator |

### Production Blockers (Phase 26.12)

1. **Multilingual model reliability** — Groq `openai/gpt-oss-120b` tested with limited Sinhala/Tamil/Romanized expressions; broader coverage needs synthetic fixture expansion
2. **Correction state management** — ensuring changed fields propagate correctly through dependent validation and confirmation re-computation
3. **Reference to prior answers** — authoritative state must be consulted via Supabase, not conversation summary alone
4. **Romanized Sinhala normalization** — consistent mapping of `mage rakiyawa` / `en rakiyawa` to Sinhala script labels
5. **Concurrent conversational edits** — conflict detection when applicant edits while agent proposes

### Files Referenced

- `server/agent/orchestrator.ts` — `runSenfinAgentTurn()`, intent routing, language detection, tool execution
- `server/agent/model-provider.ts` — `createGroqChatModel()`, `probeGroqModels()`, `classifyProviderError()`
- `server/agent/tools/definitions.ts` — tool catalog with `execute` functions for employment, residential, banking edits
- `src/lib/onboarding/application-tools.ts` — `prepareApplicationUpdate()`, `confirmApplicationUpdate()`, field identification
- `src/lib/onboarding/draft-edits.ts` — draft mutation, compare-and-set, revision validation
- `src/contexts/Intake.tsx` — application state, `application.updated` event handling
- `src/App.tsx` — UI waits for `application.updated` event with matching ID and successor revision
- `src/lib/onboarding/optional-answers.ts` — candidate values, deterministic derivations
- `src/lib/onboarding/geography.ts` — province/district lookup (for address validation)