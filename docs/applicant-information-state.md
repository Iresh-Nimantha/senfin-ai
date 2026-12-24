# Applicant state

Migration 0017 adds one user-owned preparation draft, scoped to the Supabase UUID. It is not scoped to multiple applications. Its revision is independent of application revisions. The browser uses a 300 ms delay and serial writes. Wait for Saved before closing. An older tab cannot overwrite a newer revision through the API. Reloading after conflict discards that tab's local changes. Save failures offer retry.

A candidate retains its original string, editable value, source, optional page and page confidence, timestamps, confirmation, rejection and one alternative. Visibility, status and priorities are recomputed. A rejection leaves an empty marker so later automatic proposals cannot silently repopulate the field. Corrections remove confirmation. A child can be retained for later review when temporarily hidden.

No raw files or complete OCR transcript are saved here. Removing a selected file does not erase fields already copied to the draft. Clear those separately. RLS restricts rows to their owner, including direct authenticated database access. Direct owner writes can bypass REST-layer validation. Treat every value and every confirmation as untrusted. No granting KYC, staff or legal authority from this table.
