# Supabase SMS Provider Setup

## Overview
Phase 05 invokes real Supabase Auth SMS verification (`client.auth.updateUser({ phone })` and `client.auth.verifyOtp({ phone, token, type: 'phone_change' })`). If Supabase Auth does not have a Phone provider and SMS gateway enabled, the server returns an honest HTTP `503` (`delivery_failed`) explaining that an administrator must configure the provider.

## Required Supabase Dashboard Configuration
Project URL: `https://iuaezgsihmpenjtswzwa.supabase.co`

1. Open **Supabase Dashboard → Authentication → Providers → Phone**.
2. Toggle **Enable Phone provider** on.
3. Choose an SMS provider supported by Supabase (for Sri Lankan `+94` delivery, e.g., **Twilio**, **Twilio Verify**, **MessageBird**, **Vonage**, or **Textlocal** — or a custom Send SMS Auth Hook for local Sri Lankan SMS gateways).
4. Enter provider credentials inside Supabase Auth settings only (never hardcode SMS credentials in `.env.example`, client code, or this repository).
5. Configure **SMS OTP Length** (default `6`), **SMS OTP Expiry** (recommended `300` seconds), and **SMS Template** (for example: `Your Senfin CDS verification code is {{ .Code }}`).
6. Confirm **Secure phone change** policy in Supabase Auth matches your broker compliance policy.
7. Test delivery to a real Sri Lankan mobile number (`+947XXXXXXXX`) — SMS gateway charges apply per message.

## Optional Server Environment Variables
If you customize OTP policy in Supabase Auth, keep the server UI aligned via these optional environment variables:
- `SUPABASE_PHONE_OTP_LENGTH` (integer `4–8`, default `6`)
- `SUPABASE_PHONE_RESEND_COOLDOWN_SECONDS` (integer `30–300`, default `60`)
- `SUPABASE_PHONE_OTP_EXPIRY_SECONDS` (integer `60–900`, default `300`)

## Current Runtime Verification Limitation
Because direct Supabase Admin / SQL credentials and a live SMS gateway balance are not exposed to the headless build environment, live SMS delivery cannot be confirmed automatically. An administrator must complete the Dashboard steps above and test with a real Google-authenticated applicant account and Sri Lankan SIM.
