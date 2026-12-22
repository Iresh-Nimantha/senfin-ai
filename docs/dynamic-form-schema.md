# Dynamic Form Schema

All dynamic questionnaire payloads are typed in `server/questionnaire/types.ts` and validated with strict Zod schemas in `server/questionnaire/schemas.ts`.

## Core Entities
- **`QuestionnaireDefinition`**: `questionnaireId`, `applicationId`, `categoryKey`, localized `title` / `description`, `language` (`en` | `si` | `ta`), version stamps (`rulesVersion`, `fieldRegistryVersion`, `questionnaireVersion`, `referenceDataVersion`, `applicationRevision`), `isStale`, `stalenessReasons`, `questions`, `groups`, `dependencies`, `circularDependencyErrors`, `completionRequirements`, `availableActions`, `createdAt`.
- **`QuestionnaireQuestion`**: `questionId`, `fieldKey`, `categoryKey`, `groupKey`, localized `label` / `description` / `helpText` / `placeholder`, `inputType`, `dataType`, `requiredState`, `applicabilityState`, `selectionReason`, `reconciliationStatus`, `suggestedValue`, `maskedSuggestedValue`, `currentValue`, `sourceReference`, `validationRules`, `allowedOptions`, `optionSource`, `visibilityConditions`, `dependencyFields`, `confirmationRequired`, `allowAutoConfirm: false`, `isComplianceQuestion`, `questionVersion`, `legalTextLocked`, `sensitivityClassification`, `editableState`, `displayOrder`, `hasConflict`, `conflictIds`, `validationErrors`, `approvalNotice`.
- **`QuestionnaireGroup`**: Groups 3–6 related standard fields; complex declarations (`compliance_pep`, `consent_terms`) set `isComplexDeclaration: true` and render single-column in isolation.

## Identifier String Discipline
Sensitive numeric-looking identifiers (`nic_number`, `tin_number`, `dividend_bank_account`, `residential_postal_code`, `correspondence_postal_code`) use `dataType: 'identifier_string'` and `preserveLeadingZeros: true` so leading zeros such as `00123456` or `091234567V` are never converted to numbers.

## Pending Official Data Notices
Fields whose authoritative rules or lists have not yet been supplied carry `requiredState: 'pending_rule_approval'` and/or `approvalNotice` (`income_range`, `source_of_funds`, `tin_number`, `bank_name`, `bank_branch`, and draft compliance declarations).
