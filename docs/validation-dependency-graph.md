# Validation Dependency Graph

Implemented in `server/validation/validation-dependency-graph.ts`.

## Structure
`buildValidationDependencyGraph()` constructs reverse adjacency indexes from `VALIDATION_RULE_REGISTRY`:
- `fieldToRuleIds`: Maps each `fieldKey` to every rule that depends on or targets that field.
- `documentTypeToRuleIds`: Maps each document type to dependent rules.
- `ruleToDependentRuleIds`: Maps each `ruleId` to downstream rules (e.g., confirmation integrity and readiness checks).
- `ruleCycles`: Array of detected cycles computed via DFS recursion stack traversal.

## Cycle Safety
Automated unit testing (`tests/phase14.test.ts`) asserts `graph.ruleCycles` is empty (`[]`), guaranteeing deterministic termination of transitive dependency resolution.

## Impact Resolution
`resolveImpactedRuleIds({ changedFieldKeys, changedDocumentTypes })` traverses reverse field/document maps and downstream rule edges to produce the minimal set of rules requiring re-execution during incremental validation.
