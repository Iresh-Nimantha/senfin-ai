# Phone Normalization Rules

## Library & Defaults
Normalization is implemented in `src/lib/phone/normalization.ts` using **`libphonenumber-js`** (`parsePhoneNumberFromString`).
- Default country: Sri Lanka (`LK`)
- Default calling code: `+94`
- Output format: strict E.164 (`+947XXXXXXXX`)

## Accepted Sri Lankan Mobile Formats
All of the following normalize to `+94771234567`:
- `0771234567` (local trunk prefix)
- `771234567` (9 national digits)
- `+94771234567` (E.164)
- `0094771234567` (international `00` dial prefix)
- `077-123 4567` / `(077) 123-4567` (whitespace, hyphens, parentheses stripped)

## Rejection Rules
| Condition | Error Code | Reason |
| --- | --- | --- |
| Blank / whitespace | `EMPTY_PHONE` | Input required |
| Letters, symbols, wrong length | `INVALID_FORMAT` | Fails regex or `libphonenumber-js` validity check |
| Non-`LK` country code (default mode) | `UNSUPPORTED_COUNTRY` | Only Sri Lankan (`+94`) mobile numbers supported |
| Fixed-line or non-`7` prefix (e.g., `0112345678`) | `NOT_MOBILE` | Must match `^7\d{8}$` national mobile pattern |

## Safe Masking
`maskPhoneNumber` formats `+94771234567` as `+94 77 ••• ••67` for UI summaries, assistant context, and sanitized audit logs. Short or missing strings return `••••`. Valid formatting **never** implies phone ownership or verification.
