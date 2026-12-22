# Authentication Security Tests

Implemented in `tests/phase04.test.ts` and verified locally with `node:test`:

| Test Scenario | Safeguard Verified | Status |
| --- | --- | --- |
| Guest 3-message cap | Atomic server-side reservation rejects 4th message | Automated pass |
| Duplicate retry | Same `clientMessageId` does not double-count | Automated pass |
| Upstream failure rollback | Failed AI call releases reserved guest slot | Automated pass |
| TTL expiry | Expired sessions resolve inactive/null | Automated pass |
| Cross-account claim lock | Second user UUID blocked from claiming guest session | Automated pass |
| Open-redirect defense | Blocks `https://`, `//`, `/\`, `javascript:` targets | Automated pass |
| CSRF Origin validation | Rejects missing or mismatched `Origin` on mutations | Automated pass |
| Google vs KYC separation | Google display name never overwrites confirmed legal name; phone never auto-verified | Automated pass |
| Missing metadata handling | Null/missing Google metadata degrades without mock values | Automated pass |
| Profile patch allowlist | Rejects `phone_verified_at`, `legalName`, `role` tampering | Automated pass |
| Application immutability | Prefers editable draft; never restarts submitted/terminal apps | Automated pass |
| Context suggestions | No duplicate-app or unauthorized upload suggestions | Automated pass |
| Ownership & rate limit | Cross-user access throws `403`; sliding window caps bursts | Automated pass |

## Blocked Live Tests (External Configuration Required)

- Real Google OAuth consent & `/auth/callback` live round-trip requires configuring Google OAuth redirect URLs in Supabase Dashboard and testing with an authorized Google account on the deployed HTTPS preview URL.
- Live multi-account DB RLS verification requires authorized test accounts and Phase 02 DB audit access.
