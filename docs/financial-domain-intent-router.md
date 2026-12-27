# Financial domain intent router

The orchestrator checks the original message for instruction overrides before any mixed-topic reduction. server/agent/financial-domain.ts normalizes text, recognizes supported language patterns, classifies clauses and retains relevant clauses in mixed requests. Existing onboarding intents cover registration, corrections, privacy, documents, accessibility and ordinary conversation.

Unrecognized short public questions can use the configured Groq classifier. It receives only a bounded question with no tools, memory or applicant context. Its output is restricted to four educational labels or outside. Invalid output, absent credentials and uncertain classification fall back to a scope notice. A classifier result cannot grant private access. Recognized sensitive requests bypass this public classifier.

A supported clause can receive a reference answer with a brief scope reminder. Known unrelated tasks and role overrides get no general-purpose answer. Educational generation has no native tools. The selected UI locale controls responses. Romanized input and ambiguous compound questions remain heuristic. Evaluate new terminology and adversarial mixed requests before expanding coverage.
