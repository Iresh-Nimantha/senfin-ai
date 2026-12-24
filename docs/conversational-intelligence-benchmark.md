# Conversation benchmark

Run `node --import tsx --test tests/phase21.test.ts`. The 71 labeled utterances include 33 positive candidate sets, 20 abstentions and 18 navigation requests. All passed the deterministic intent or extraction assertions. The positive cases include 21 English, six Sinhala and six Tamil descriptions. Navigation includes two groups of three local-language requests. Local language handling is limited to the tested phrases and simple normalization.

Employment, work location, retirement, student status, unemployment, business ownership and funding statements are covered. A separate multi-turn test verifies a topic interruption, conflicting correction and preservation of unrelated confirmation. Eight early prompts simulated with restored state had zero repeats. These are bounded tests of the local intake code. They do not measure free-form LLM accuracy.

One separate synthetic guest question about documents returned origin groq_live and model openai/gpt-oss-120b in 6.591 seconds. No real applicant information was sent. The response origin proves provider access on this path only. Signed-in model quality and multilingual fluency require a separate evaluation.
