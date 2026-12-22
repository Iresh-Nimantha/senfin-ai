# Mobile Camera Capture (Phase 10)

Implemented in `/src/components/documents/CameraCaptureModal.tsx` with localized guidance in `/src/lib/documents/client-validator.ts`.

- Prefers rear camera (`facingMode: { ideal: 'environment' }`) for documents and front camera (`user`) for conditional selfies.
- Never activates the camera without deliberate modal open by the user.
- Stops every `MediaStreamTrack` immediately on capture, cancel, close, or unmount; no video is recorded or retained.
- Provides document-specific tips (NIC flat/both sides/no glare, bank header page only without unnecessary transactions, address proof name/address/date) in English, Sinhala, and Tamil.
- Gracefully falls back to standard `<input type="file" accept="image/*" capture="environment">` when permissions are denied or `getUserMedia` is unavailable.
