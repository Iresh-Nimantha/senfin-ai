# Question Dependency Graph

Implemented in `server/questionnaire/dependency-resolver.ts`.

## Dependency Edge Types
- `visibility`: controls conditional question visibility.
- `options_filter`: scopes downstream options (e.g. `bank_name` → `bank_branch`).
- `invalidation`: clears stale downstream values when a parent changes.
- `default_suggestion`: flags derived suggestions needing refresh (e.g. `full_legal_name` → `name_with_initials` / `surname`, `nic_number` → `date_of_birth`).
- `confirmation_impact`: tracks affected categories requiring re-confirmation.

## Cycle Detection
`analyzeDependencyGraph` runs 3-color DFS over `QUESTION_DEPENDENCY_EDGES` and reports any circular dependency paths in `QuestionnaireDefinition.circularDependencyErrors`. Unit tests verify the production graph has zero cycles and synthetic cycles are detected reliably.

## Cascading Invalidations
- Changing `bank_name` clears `bank_branch` across client UI state, server draft saves, and confirmed persistence (preventing cross-bank branch mismatches).
- Setting `correspondence_same_as_residential` to `'same'` (or `true`) clears `correspondence_address_line1`, `correspondence_city`, and `correspondence_postal_code`.
- Setting `pep_declaration` to `'no'` clears `pep_details` in the UI.
- Setting `tax_residency_outside_sl` to `'no'` clears `foreign_tax_jurisdiction` in the UI.
