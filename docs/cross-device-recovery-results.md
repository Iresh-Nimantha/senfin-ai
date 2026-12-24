# Recovery and ownership

A transaction on the connected Supabase project ran with the authenticated role, using an existing owner without a draft and synthetic rows. A draft candidate was inserted, confirmed and read at revision two. A synthetic conversation and message were inserted and read. A different request UUID could see none of those three rows, and its attempted draft update matched no row. All test writes rolled back. This checks database policies under role simulation, not two independent OAuth sessions.

The operator confirmed session retention after refresh. Automated Edge with a simulated API restored a corrected account string and draft state after reload. Missing answers and prompt order are derived from persisted values. A real extraction, document metadata, conversation or draft surviving browser restart, logout and login or another device was not demonstrated. No session cookies were copied between profiles.

For an authorized staging test, save only a synthetic draft, record the revision and count of pending questions, restart the browser, reauthenticate, then compare them on a second device. Sign in with another authorized account and check for an independent empty workspace. Use the original account to confirm that a stale second tab cannot overwrite a newer revision.
