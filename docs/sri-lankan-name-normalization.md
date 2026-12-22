# Sri Lankan Name Normalization & Matching

- **Normalizer**: `/server/reconciliation/name-normalizer.ts` preserves original legal spelling and Unicode scripts (`latin`, `sinhala`, `tamil`, `mixed`) via NFC normalization. Strips Zero-Width Joiner/Non-Joiner (`\u200B`–`\u200D`, `\uFEFF`) strictly inside `comparisonKey` (Phase 11 Tesseract `sin`/`tam` emits `\u200C`).
- **Parser**: `/server/reconciliation/name-parser.ts` (`2026.12.1-lk-name`) handles single-word, multi-word (ge/clan boundary warning), hyphenated surnames/given names, honorific prefixes/suffixes, already-initialed names, and non-Latin scripts without inventing initials.
- **Matcher**: `/server/reconciliation/name-matcher.ts` returns `exact_match`, `normalized_match`, `compatible_format`, `possible_match`, `conflicting`, or `insufficient_information`. Every match still requires explicit applicant confirmation.
