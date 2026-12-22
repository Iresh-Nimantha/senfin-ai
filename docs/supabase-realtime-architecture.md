# Supabase Realtime Architecture — Phase 16

## Client Manager (`src/lib/realtime/connection-manager.ts`)
- Singleton `realtimeConnectionManager` reuses `getSupabaseBrowserClient()` rather than creating per-component WebSockets.
- Uses private, scoped channel names constructed by `buildPrivateApplicationChannel` (`private:application:<id>`) and `buildPrivateApplicantChannel` (`private:applicant:<id>`).
- Broadcast envelopes (`RealtimeBroadcastEnvelope`) carry minimized metadata only — never raw KYC data or secrets.

## Honest Unconfigured State
- When `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is unset, `getStatus()` returns `'disconnected_unconfigured'` and UI renders `"Live updates pending Supabase setup"`.
- No fake `setInterval` or `setTimeout` polling/simulation is used.

## Lifecycle Cleanup
- `App.tsx` calls `realtimeConnectionManager.resetAll()` inside `handleSignedOutReset` to remove all private channels, clear reconnect timers, and wipe seen-event deduplication caches on logout or account switch.

## Pending Live Verification
- Live WebSocket handshake and Broadcast RLS checks require a configured Supabase publishable key and approved publication migration in staging.
