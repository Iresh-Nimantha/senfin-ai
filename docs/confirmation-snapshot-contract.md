# Confirmation Snapshot Contract

Implemented in `server/confirmation/confirmation-snapshot.ts` (`CONFIRMATION_SNAPSHOT_SCHEMA_VERSION = '1.0.0'`).

## Canonicalization Rules
A category confirmation snapshot hashes a canonical, lexicographically key-sorted JSON payload containing:
- `schemaVersion`
- `categoryKey`
- Sorted field entries belonging **only** to that category (`fieldKey`, exact string `value`, `origin`, `isConfirmed`)
- Active (non-replaced) document references relevant to that category (`documentId`, `documentType`, `version`)

## Deliberate Exclusions
- **Volatile timestamps** (`builtAt`, `confirmedAt`, `updatedAt`) are excluded so identical data produces an identical hash across time.
- **Unrelated categories** are excluded so editing `contact` or `bank` never changes the hash for `personal`.
- **Application revision alone** does not invalidate a hash if the category's canonical payload is unchanged.

## Identifier Preservation
String values such as `"00123456"` remain quoted JSON strings in the canonical serialization so leading zeros participate directly in the SHA-256 digest.

## Digest Format
Lowercase hexadecimal SHA-256 (64 characters). UI badges display an 8-character prefix for human inspection while API verification enforces full 64-character equality.
