# Reconciliation Evaluation Results

Measured strictly from automated deterministic unit tests (`npm test` → `tests/phase12.test.ts`). No time-savings percentages or production accuracy metrics are claimed.

- **Test suite**: 103/103 total tests passing (13 dedicated Phase 12 test blocks passing).
- **Name matching & Unicode**: Passed NFC preservation, ZWNJ/ZWJ comparison stripping (`sin`/`tam`), single/multi/hyphenated/prefix/suffix/initialed parsing, cross-script `possible_match`, and Google profile conflict separation.
- **NIC derivation & age**: Passed old 9+V/X & new 12-digit parsing, leading-zero preservation (`001234567V`), derived-vs-visible DOB mismatch conflict, `Asia/Colombo` timezone, and leap-day birthday transition (`2026-02-28` → `25`, `2026-03-01` → `26`).
- **Address matching**: Passed abbreviation normalization, conflicting street number, and conflicting postal code detection.
- **Bank & branch references**: Default registry reports `pending_approved_seed` with 0 fabricated codes; synthetic fixture test verified exact/alias matching, cross-bank isolation, and unknown preservation.
- **Smart defaults safety**: `falseAutoDefaultCount = 0`; all prohibited compliance/financial/tax/consent fields blocked.
- **Conflict resolution & invalidation**: Optimistic concurrency conflict rejection (`REVISION_CONFLICT`), immutable history entry, and isolated per-category snapshot invalidation verified.
