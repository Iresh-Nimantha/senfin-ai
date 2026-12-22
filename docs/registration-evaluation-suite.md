# Registration Evaluation Suite (Scenarios 1–30)

Automated deterministic tests live in `tests/phase09.test.ts` and cover:
- Scenarios 1–3: Guest general chat vs registration intent and authentication task.
- Scenarios 4–7: Level 1 phone verification gate, Level 2 initialization, and active document stage.
- Scenarios 8–10: Conditional document rules (`address_proof`, `selfie`, `tin_evidence`) and unknown rule handling.
- Scenarios 11–12: Extraction job status tracking, failure recovery, and parallel execution.
- Scenarios 13–16: Missing fields, conflicts, confirmation persistence, and targeted SHA-256 invalidation.
- Scenarios 17–19: Safe intelligent default guardrails and requirement-based progress calculation.
- Scenarios 20–25: State machine actor boundaries, terminal locks, revision conflicts, broker workflow requirement, Phase 15 submission gate, and strict Zod schema rejection.
- Scenarios 26–28: Submission readiness blockers, locked submitted state, PII-free idempotent event emission.
- Scenarios 29–30: Multilingual (`en`/`si`/`ta`) stage labels, registries, and all 18 Phase 09 native agent tools (10 reused + 8 new = 51 total catalog tools).
