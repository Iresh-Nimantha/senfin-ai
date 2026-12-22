# Signed-in chat, phone verification and attachment QA

Local Express and Vite on http://localhost:3000. Node 22.14.0. Followed the bug-reproduction workflow from petrkindlmann/qa-skills. No Git history was available for bisect.

## Reproduction and regression

Use a synthetic caller with a verified phone and send a greeting. Before the fix, Groq rejected 144 native tool definitions with HTTP 400 (maximum 128). The app retried the same payload and reported a network failure. An unverified signed-in caller with 111 tools received HTTP 200. The regression in tests/phase06.test.ts failed before the change and passed after it. The catalog still contains 144 tools. Each request now selects at most 48 based on the caller, intent and prompt.

| Scenario | Evidence |
| --- | --- |
| Signed in, before and after phone verification | Real Groq HTTP 200 for both synthetic contexts. LangChain streamed both greetings and a verified registration resume prompt. |
| Test phone | Mocked Supabase phone_change with a synthetic Sri Lankan test pair. Success, invalid, expired, account mismatch, number mismatch and missing confirmation checked in tests/phase05.test.ts. Wrong number failed the regression before the fix. |
| Current application | Removed the earlier handler shadowing the workflow response. Client retains the draft ID on initial load and refresh. Needs live draft validation. |
| Attachment dialog | Edge via Playwright. Paperclip opens the dialog. Guest sees preview and sign-in. At 375 by 720, unsupported Markdown triggered an alert, a sample PNG appeared in the list, no horizontal overflow, Escape closed the dialog. |
| Automated suite | 180 passed, zero failures. TypeScript and production build passed. |

## Remaining live checks

1. Sign in with a dedicated Google test account. Send a greeting, open Profile and verify a phone registered in Supabase Auth test OTP settings. Use the dashboard code. Never put a test bypass in client code.
2. Reload, send a greeting and resume registration. Verify history and an existing draft remain accessible to the same account.
3. Check the attachment dialog on a device with a camera. Use synthetic documents only. Live upload and submission gates remain off. No account changes or real file transfers performed.
