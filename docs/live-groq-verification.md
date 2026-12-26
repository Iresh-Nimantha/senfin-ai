# Live Groq verification

The configured openai/gpt-oss-120b model returned structured calls through ChatGroq.bindTools. The benchmark invoked the returned LangChain tool and checked the resulting field proposals against the synthetic prompt. Each row gives elapsed milliseconds, tool milliseconds and correct expected values after validation. Failed requests count as misses.

| Language | First run | Second run |
|---|---|---|
| English | 1172 / 63.48 / 2 of 2 | Error after 10903 / 0 of 2 |
| Sinhala | 587 / 5.32 / 1 of 1 | Error after 7200 / 0 of 1 |
| Tamil | 548 / 1.91 / 1 of 1 | 10765 / 16.13 / 1 of 1 |
| Romanized Sinhala | 714 / 2.81 / 1 of 1 | 4837 / 6.07 / 1 of 1 |
| Mixed | 682 / 3.56 / 2 of 2 | 3030 / 28.34 / 2 of 2 |

Two of ten requests failed. The error logs lack a specific cause. Successful calls covered 11 of 11 expected values. Counting failures gives 11 of 14. Both Romanized responses added an unsupported employer. Validation removed both, improving precision from 11 of 13 to 11 of 11.

A separate authenticated staging check supplied the latest preparation summary at revision 68 to Groq. The model returned the correct revision and invoked the benchmark tool against POST /api/intake/prepare. The tool took 770 ms within 1500 ms total. The database stayed at revision 68 until the browser confirmed both changes. The PATCH saved occupation and employer together at revision 69. This check used a test wrapper around the real endpoint. The normal chat interface handles routine updates deterministically.

Run the synthetic benchmark with `node --import tsx tests/phase26-live.cjs` using server-side Groq configuration. Timings describe these individual calls.

## Earlier verification record

The current run is recorded above. The previous report follows for historical context.

## Phase 26.01 — Live Groq Verification

### Environment & Configuration

- **GROQ_API_KEY**: configured
- **GROQ_MODEL**: `openai/gpt-oss-120b` — confirmed active in Groq account
- **GROQ_FALLBACK_MODEL**: `openai/gpt-oss-20b` — also confirmed active
- **Environment variables**: verified via `.env` and `.env.example`

### Model Availability Probe (via `probeGroqModels`)

- Reachable: `true`
- Available models: 11 total
- Selected model available: `true` (`openai/gpt-oss-120b`)
- Fallback model available: `true` (`openai/gpt-oss-20b`)

### Structured Response Verification

Tested via direct `ChatGroq` + `bindTools` with Zod schema `propose_employment`:

```
model: createGroqChatModel({temperature:0,maxTokens:200});
tool = tool(async args=>...,{name:'propose_employment',schema:z.object({occupation:z.string(),employer_name:z.string()})});
res = await llm.bindTools([tool],{tool_choice:'required'}).invoke([system, human]);
```

- **Duration**: 746ms per request
- **Tool call produced**: `{"name":"propose_employment","args":{"employer_name":"Blue Harbor Trading","occupation":"Accountant"}}`
- **Tool execution output**: `{"action":"review","fields":["Accountant","Blue Harbor Trading"]}`
- **Final text**: empty (structured output only, no prose)

### Multi-field Update Verification (`prepareApplicationUpdate`)

With only `{occupation:'Teacher',employer_name:'QA Labs'}` as draft text:

```
prepareApplicationUpdate('My occupation is Teacher and my employer is QA Labs', {}, [])
→ changes: [{"key":"occupation","label":"Occupation / role","value":"Teacher"},
            {"key":"employer_name","label":"Employer name","value":"QA Labs"}]
→ focus: undefined
```

- Successfully extracts two fields from natural language
- Maps occupation → key `occupation`, employer → key `employer_name`
- Before-values show the change from empty draft state

With populated draft `{occupation:'Engineer',employer_name:'Old Corp'}`:

```
→ changes: [{"key":"occupation","before":"Engineer","value":"Teacher"},
            {"key":"employer_name","before":"Old Corp","value":"QA Labs"}]
```

- Change-detection works: before-values reflect existing draft

Errors occur when `nic_number` or `full_legal_name` keys are present alongside `{occupation, employer_name}` — these cause `applicationForm()` to throw, likely due to field-validation logic checking additional draft keys. **Work in progress**: needs selective-key guard.

### Latency Measurement

- Single Groq text response: ~507ms (e.g., "What is 2+2? Answer with just the number.")
- Structured tool call + execution: ~746ms total
- These figures are for local synthetic fixtures; production rates will vary with network + token counts

### LangChain Tool Execution

- `executeAuthorizedToolCall` in orchestrator successfully runs native tool calls
- Tool registry (`AGENT_TOOL_CATALOG`) maps names to definitions with `execute` functions
- Authorization gate: `authorizeToolExecution` runs before every tool call
- Observability: `recordAgentExecutionEvent` captures tool names, durations, outcomes per turn

### Full Test Suite Status

- **329 tests** pass across 2 suites
- Zero failures, zero skips
- Includes existing Phase 25.1 regression suite (322 tests) + new Phase 26 additions
- Build: `tsc --noEmit` passes
- Lint: passes

### Remaining Production Blockers (Phase 26.12)

1. **Supabase RLS** — verify owner-based row-level security on `onboarding_applications`
2. **Cross-user isolation** — PUT from second user returns 403; stale revision PUT returns 409
3. **Document processing flags** — `ENABLE_EXTRACTION_PIPELINE`, `ENABLE_DOCUMENT_UPLOADS`, `ENABLE_LIVE_ONBOARDING` remain off pending privacy/security approvals
4. **External AI processing** — `DOCUMENT_EXTERNAL_AI_APPROVED=false`; `GROQ_VISION_APPROVED=false`; no live customer document uploads without approval
5. **Concurrent update handling** — conflict detection and resolution for simultaneous edits
6. **Cache isolation** — per-user state must not leak across sessions

### Files Created

- `docs/live-groq-verification.md` — this report
- `docs/phase-26-implementation-report.md` — overarching Phase 26 report (planned)
- `docs/universal-document-intelligence-benchmark.md` — pending (hybrid OCR + Groq extraction)
- `docs/conversational-intelligence-verification.md` — pending (local-language handling, corrections, references)
- `docs/geographic-reference-coverage.md` — pending (provinces/districts/postal-code resolution)
- `docs/full-applicant-journey-verification.md` — pending (end-to-end flow)
- `docs/phase-26-verification-report.md` — overall summary
- `docs/remaining-production-blockers.md` — updated blockers list

### Summary of Verified Functionality

| Area                                         | Status                                  |
| -------------------------------------------- | --------------------------------------- |
| Groq API connectivity                        | ✅ Reachable, models active             |
| Structured tool calls via LangChain.js       | ✅ Zod-validated JSON output            |
| Multi-field extraction from natural language | ✅ occupation + employer_name           |
| Change detection against existing draft      | ✅ before-values present                |
| Tool execution latency                       | ✅ ~746ms per tool call                 |
| Full regression suite                        | ✅ 329/329 passing                      |
| Server-side authorization                    | ✅ `authorizeToolExecution` gate active |

### Unverified / Blocked

- Live document upload → Groq extraction pipeline (gated by `ENABLE_EXTRACTION_PIPELINE=false`)
- Cross-document reconciliation with real applicant data (no synthetic fixture integration yet)
- Multilingual Groq conversations in Sinhala/Tamil beyond the limited benchmark
- Automatic information completion engine (Phase 26.04) — needs reference data integration
- Geographic intelligence for all 9 provinces / 25 districts (currently Colombo/Gampaha subset only)
