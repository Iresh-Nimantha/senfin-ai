# Address Normalization & Matching

- **Normalizer**: `/server/reconciliation/address-normalizer.ts` preserves original address text verbatim, extracts 5-digit Sri Lankan postal codes and street/premises numbers, and expands common abbreviations (`rd` → `road`, `mw` → `mawatha`, etc.) only in the comparison key.
- **Matcher**: `/server/reconciliation/address-matcher.ts` returns `exact_match`, `normalized_match`, `likely_same_location`, `conflicting`, or `insufficient_information`. Distinct street numbers or distinct postal codes always report `conflicting`.
- Correspondence address defaults to residential address **only** when the applicant explicitly selects `correspondence_same_as_residential = true`.
