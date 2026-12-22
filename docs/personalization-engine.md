# Personalization Engine

`server/memory/personalization.ts` derives a minimal, safe `PersonalizationProfile` per turn:

- **Language**: Respects detected turn script (`si` / `ta`) first, then explicit user preference (`en` / `si` / `ta`), then profile default.
- **Response Style**: `concise` vs `detailed` step-by-step guidance.
- **Explanation Complexity**: `beginner` plain-language vs `standard` financial terminology.
- **Greeting Hygiene**: Uses display name only on the first turn of an authenticated session.
- **Guest Isolation**: Returns `enabled: false` and `displayName: null` for unauthenticated users.

Personalization directives are appended as non-authoritative preferences and can never override system security rules, verification gates, or official KYC status.
