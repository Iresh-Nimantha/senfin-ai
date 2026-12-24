# Real authentication

23 December 2026 · [Local check](http://localhost:3000/tests/session-check.html)

The operator reported Google login and verification with the configured Supabase test OTP in another browser. The operator reported all read-only checks passing after refresh. These check the backend session, Google provider, presence of display name and avatar URL, email and mobile flags, matching user IDs between session, assistant context and private draft, conversation API availability and a second session request. No credential, number or UUID is printed.

The separate automated Edge profile was a guest with HTTP 401 on the draft endpoint. A separate aggregate metadata check on the connected Supabase project found Google identity, email, avatar, name and phone confirmation indicators, but no matching profile verification timestamp. Aggregate results do not identify the operator. The profile service already preferred Auth in its normal path. The shared mapper now covers fallback paths and avoids pairing an old profile number with a new Auth confirmation. Email verification requires the email-specific timestamp. The read-only browser check preceded the final server restart.

[Supabase test numbers](https://supabase.com/docs/guides/auth/testing-auth-flows) use fixed codes. No actual SMS delivery, carrier latency, provider expiry or live resend throttling was measured. Validation and same-user safeguards have synthetic coverage. The before/after UUID of a real mobile change, actual avatar rendering, logout and account switching remain unobserved.
