# Document Evaluation Suite (Phase 10)

Covered by automated tests in `/tests/phase10.test.ts` (synthetic buffers only; zero real applicant PII):
- Executable, archive, SVG, HTML, and MIME-spoofed uploads rejected.
- Truncated/corrupted JPEG rejected cleanly via Sharp decode guard.
- PII-free UUID storage path validation and traversal rejection.
- Application-scoped SHA-256 duplicate detection (zero cross-applicant leakage).
- Sharp quality assessment separating crisp synthetic NIC card from blurry and underexposed frames, with trilingual (`en`/`si`/`ta`) retake feedback.
- PDF active JavaScript rejection and clean PDF native-text inspection via `pdfjs-dist`.
- Non-destructive Sharp derivative generation (3 derivatives, EXIF stripped).
- Local classifier ambiguity (bank sub-types), filename mismatch, future `tin_proof` separation, and Groq Vision privacy gate.
- 14-state lifecycle DB mapping, `superseded` finality, extraction idempotency key, deletion retention protection, and HMAC job signature replay rejection.
- All 11 required Phase 10 agent tools verified present in `AGENT_TOOL_CATALOG`.
