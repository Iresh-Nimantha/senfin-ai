# End-to-end preparation

The latest 390 × 844 Edge run used simulated auth and draft responses, with a real React UI, OCR worker, PDF parsing and server draft schema. It passed discard-before-save, OTP message protection, six-field introduction, single-file analysis, NIC decoding, bank PDF batch analysis, preserving a leading zero, editing and confirming one bank number, horizontal overflow check, page reload, missing details and resume. Recovery used the in-test API only.

The fixture does not submit a broker application, verify identity, provision a storage object or prove SMS delivery. Real browser and database checks are documented separately. No single live end-to-end flow was completed. The manual read-only session page is available only during local Vite development.

Check loading states by opening draft recovery, saving a correction and scanning a photo. The dedicated indicators are Loading, Saving and per-page OCR progress. Thinking is rendered for the streaming chat placeholder while waiting for response text. It is a chat request indicator, not provider-side reasoning telemetry.
