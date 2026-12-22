# Generative UI Contract

## Security Model

The assistant never renders arbitrary HTML, inline JavaScript, or unregistered component names. Structured UI blocks emitted alongside an assistant turn must pass through `parseGenerativeUiBlock(raw)` in `src/lib/generative-ui/schemas.ts`, which enforces a strict Zod `discriminatedUnion` over exactly 21 allowlisted component types.

If validation fails (unknown `type`, invalid enum value, out-of-range integer, malformed payload), `parseGenerativeUiBlock` **fails closed** by returning `null` and `GenerativeUiRenderer` renders nothing rather than falling back to unsafe markup.

## Allowlisted Component Types (21)

1. `AuthenticationCard` — guest cap strictly `<= 3` (`guestLimit` defaults to `3`).
2. `PhoneVerificationCard` — OTP cooldown capped `0–300` seconds.
3. `RegistrationStepper` — validates 5 UI stage IDs mapped to DB stages `verify | complete | review`.
4. `DocumentRequirementsCard`
5. `DocumentUploadCard` — `uploadsEnabled` defaults to `false`.
6. `DocumentPreviewCard`
7. `DocumentQualityCard`
8. `ExtractionProgressCard` — covers all 12 documented extraction stages.
9. `ExtractedFieldsForm` — tracks provenance (`extracted | derived | suggested | manual | confirmed`); suggested values are never auto-confirmed.
10. `FieldConflictCard`
11. `MissingInformationForm`
12. `CategoryConfirmationCard`
13. `ApplicationSummaryCard`
14. `ConsentCard` — `submissionAllowed` defaults to `false`; checkboxes always initialize unchecked.
15. `SubmissionReadinessCard` — `canSubmit` defaults to `false`.
16. `ApplicationStatusCard` — enforces the 8 authoritative DB statuses (`draft`, `in_progress`, `ready_for_review`, `submitted`, `under_review`, `approved`, `rejected`, `withdrawn`).
17. `AdviserCard`
18. `NotificationCard`
19. `HumanMessageCard`
20. `CorrectionRequestCard`
21. `ErrorRecoveryCard`

## Synthetic Preview Separation

All fixtures used in **Settings → UI gallery (21)** reside in `src/lib/generative-ui/fixtures.ts` (`SYNTHETIC_UI_GALLERY_FIXTURES`) and carry explicit preview labels so synthetic data is never confused with real applicant records.
