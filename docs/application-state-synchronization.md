# Application state synchronization

The browser restores the owner’s private draft with its revision. Writes include the owner and expected revision. The server checks the authenticated owner, mobile confirmation, request origin, payload keys and existing revision. Supabase RLS enforces owner access. Concurrent writes through the API cannot silently replace a newer revision. No migration was added.

The most recent corrected value, prior value and provenance are kept on the draft. This is a bounded history, not an immutable audit trail. Lost responses and stale tabs use the existing recovery controls. A rolled-back database fixture verified an updated value, stale revision behavior and a different owner’s inability to read it.
