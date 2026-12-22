# Tesseract OCR Configuration

- **Engine**: `tesseract.js` v7.0.0 (`OEM.LSTM_ONLY`).
- **Traineddata source**: Versioned local npm packages — `@tesseract.js-data/eng`, `@tesseract.js-data/sin`, and `@tesseract.js-data/tam` (v1.0.0).
- **Offline security**: Verified `.traineddata.gz` files are copied once into `os.tmpdir()/senfin-verified-tessdata-v1` and loaded via `cacheMethod: 'readOnly'` — **zero untrusted runtime CDN downloads**.
- **Supported configurations**: `eng`, `sin`, `tam`, `eng+sin`, `eng+tam`, `sin+tam`, `eng+sin+tam`.
- **Concurrency & pooling**: Max `2` concurrent pooled workers; idle worker eviction bounds memory.
- **Timeouts & recovery**: Default `45000ms` (`OCR_TIMEOUT_MS`); timed-out or faulted workers are terminated and evicted before releasing the concurrency slot.
- **Structured output**: Passes `{ blocks: true, text: true }` to `worker.recognize(...)` to capture real text, blocks, lines, words, bounding boxes, and engine-reported confidence. Missing coordinates remain `null`.
- **Logging**: Tesseract progress callbacks are silenced so no filenames, document snippets, or PII hit stdout.
