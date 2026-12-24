# Applicant intake architecture

The existing authenticated workspace hosts IntakeProvider. A new owner or loss of mobile verification unmounts the previous session. Registration is opt-in. Opening a draft does not create an onboarding application.

1. IntakePanel and DocumentCollectionDialog share the same in-memory draft. The browser uses the questionnaire catalog, condition evaluator, local extractor, name parser and NIC decoder.
2. GET /api/intake restores the current owner's working copy. PUT checks the request origin, authenticated identity, confirmed Supabase phone, owner, schema and prior revision.
3. A user can explicitly copy eligible answers to blank editable fields in QuestionnaireDialog. They are unconfirmed there. The application API remains responsible for all official changes.
4. The existing server extraction jobs, staff workflow, readiness and immutable submission logic stay separate. The local scan cannot call signed worker endpoints or mark evidence verified.

See [state](applicant-information-state.md), [field coverage](cds-registration-field-registry.md), [verification](phase-20-verification-report.md) and [release blockers](remaining-production-blockers.md).
