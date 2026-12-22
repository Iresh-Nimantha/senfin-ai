# Extraction Confidence Policy

Implemented in `/server/extraction/confidence-policy.ts`.

## Separated Signals (No Arbitrary Accuracy Percentages)
1. `ocrEngineReportedScore`: Raw Tesseract LSTM score (`0–100`) or `null` when unavailable.
2. `modelReportedUncertaintyCount`: Explicit uncertainty notes raised by the model or normalizer.
3. `independentSourceCount`: Count of distinct `dependencyGroup` values agreeing.
4. `hasSupportingEvidence`: Whether a supporting snippet was matched in the source text.
5. `validationPassed`: Deterministic format rule result.
6. `applicantConfirmed`: Explicit applicant confirmation status.
7. `staffVerified`: Broker/staff review status (separate Admin Dashboard).

Model-reported confidence is **never** presented as calibrated probability.

## Applicant-Facing Labels
- `Consistent extraction`
- `Confirmed by you`
- `Please review`
- `Please review (format issue)`
- `Conflicting information`
- `Unable to read`
- `Information missing`
