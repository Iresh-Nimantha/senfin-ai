# Conversational editing

Example request: “Change my occupation to Senior Software Engineer.” The app looks for an explicit replacement of a locally editable field and validates it against current draft context. Review the current and proposed values, then choose Confirm and save. A stale or inapplicable proposal cannot proceed. Occupation, employer, bank branch, investment objective and current residential address have explicit mappings. Protected identifiers follow their existing forms and verification flows.

The candidate retains the previous value and source for review. The edit invalidates dependent confirmations and uses the normal revision-controlled save. The Saved indicator follows the database response. Chat edits do not directly mutate broker-authoritative records.
