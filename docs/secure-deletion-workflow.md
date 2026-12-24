# Confirmation protocol

The privacy route validates trusted Origin, getUser, phone verification and a matching verified session with a supported authentication method within ten minutes. Request a plan using a scope and optional target. The server retains a random UUID for three minutes bound to owner, session, scope, target and a digest of actions and observed records.

Only the card submits the UUID and exact phrase. CONFIRM DELETE MY INFO applies to eligible actions. CONFIRM DELETE MY ACCOUNT is reserved for a separate blocked scope. Wrong phrases consume the capability. A newer plan invalidates the prior session plan. Cancellation discards the client reference. Server restart loses pending plans. Multiple replicas require a shared atomic capability store.

The legacy memory clear and delete routes return 428. Application-layer confirmations do not restrict independent SQL or Supabase access already granted by RLS. Review grants before production.
