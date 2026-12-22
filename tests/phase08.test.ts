import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkDistributedRateLimit } from '../server/auth/rate-limit';
import {
  assertPublicKnowledgeSafe,
  chunkApprovedKnowledge,
  type KnowledgeChunkRecord,
} from '../server/rag/chunker';
import {
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  generateKnowledgeEmbedding,
  getEmbeddingConfig,
  REQUIRED_EMBEDDING_DIMENSIONS,
} from '../server/rag/embeddings';
import {
  cosineSimilarity,
  retrieveHybridKnowledge,
  tokenizeMultilingual,
} from '../server/rag/hybrid-retrieval';
import { pingRedisRest } from '../server/redis/client';

function makeFixtureChunks(): KnowledgeChunkRecord[] {
  const enPublished = chunkApprovedKnowledge({
    sourceKey: 'cds-guide-en',
    title: 'CDS Account Opening Guide',
    sourceType: 'cds_guide',
    language: 'en',
    versionLabel: 'v2.0',
    approvalStatus: 'published',
    sectionRef: 'Documents',
    pageRef: 3,
    content:
      'Individual applicants must submit a clear National Identity Card front and back copy, plus proof of residential address such as a recent utility bill.\n\nA bank account confirmation letter or passbook page is required to credit dividend payments.',
  });

  const enDraft = chunkApprovedKnowledge({
    sourceKey: 'cds-guide-en',
    title: 'Unpublished Draft Guide',
    sourceType: 'cds_guide',
    language: 'en',
    versionLabel: 'v3.0-draft',
    approvalStatus: 'draft',
    sectionRef: 'Draft',
    content: 'This draft document must never appear in applicant retrieval results for National Identity Card.',
  });

  const enSuperseded = chunkApprovedKnowledge({
    sourceKey: 'cds-guide-en',
    title: 'Old CDS Guide',
    sourceType: 'cds_guide',
    language: 'en',
    versionLabel: 'v1.0',
    approvalStatus: 'superseded',
    sectionRef: 'Legacy',
    content: 'Superseded guide for National Identity Card and dividend payments.',
  });

  const siPublished = chunkApprovedKnowledge({
    sourceKey: 'cds-guide-si',
    title: 'CDS ගිණුම් විවෘත කිරීමේ මාර්ගෝපදේශය',
    sourceType: 'cds_guide',
    language: 'si',
    versionLabel: 'v2.0',
    approvalStatus: 'published',
    sectionRef: 'ලියකියවිලි',
    pageRef: 1,
    content:
      'පුද්ගලික CDS ගිණුමක් විවෘත කිරීමට ජාතික හැඳුනුම්පතේ පිටපතක් සහ බැංකු ගිණුම් තහවුරු කිරීමේ ලිපියක් අවශ්‍ය වේ.',
  });

  const taPublished = chunkApprovedKnowledge({
    sourceKey: 'cds-guide-ta',
    title: 'CDS கணக்கு திறப்பு வழிகாட்டி',
    sourceType: 'cds_guide',
    language: 'ta',
    versionLabel: 'v2.0',
    approvalStatus: 'published',
    sectionRef: 'ஆவணங்கள்',
    pageRef: 1,
    content:
      'தனிப்பட்ட CDS கணக்கைத் திறக்க தேசிய அடையாள அட்டை நகல் மற்றும் வங்கி கணக்கு உறுதிப்படுத்தல் கடிதம் தேவை.',
  });

  return [...enPublished, ...enDraft, ...enSuperseded, ...siPublished, ...taPublished];
}

describe('Phase 08 — Hybrid RAG, Multilingual Retrieval, Embeddings & Redis', () => {
  it('blocks private applicant KYC/PII from entering shared knowledge base chunks', () => {
    assert.throws(
      () => assertPublicKnowledgeSafe('Applicant NIC: 199412345678 submitted for onboarding.'),
      /private applicant KYC\/PII/i,
    );
    assert.throws(
      () => assertPublicKnowledgeSafe('Contact applicant at investor@example.com or +94771234567'),
      /private applicant KYC\/PII/i,
    );
    assert.doesNotThrow(() =>
      assertPublicKnowledgeSafe('An individual CDS account requires a valid NIC copy and bank confirmation.'),
    );
  });

  it('chunks approved public knowledge deterministically with SHA-256 hashes', () => {
    const chunks = makeFixtureChunks();
    assert.ok(chunks.length >= 5);
    for (const c of chunks) {
      assert.match(c.contentSha256, /^[a-f0-9]{64}$/);
      assert.ok(c.sectionRef.length > 0);
    }
  });

  it('supports both gemini and google provider aliases targeting 1024-dim gemini-embedding-001', async () => {
    const g1 = getEmbeddingConfig({ EMBEDDING_PROVIDER: 'gemini', EMBEDDING_API_KEY: '' });
    assert.equal(g1.supported, true);
    assert.equal(g1.provider, 'gemini');
    assert.equal(g1.model, DEFAULT_GEMINI_EMBEDDING_MODEL);
    assert.equal(g1.dimensions, REQUIRED_EMBEDDING_DIMENSIONS);

    const g2 = getEmbeddingConfig({ EMBEDDING_PROVIDER: 'google', EMBEDDING_MODEL: 'gemini-embedding-001' });
    assert.equal(g2.supported, true);
    assert.equal(g2.provider, 'google');

    const bad = getEmbeddingConfig({ EMBEDDING_PROVIDER: 'unknown-provider' });
    assert.equal(bad.supported, false);

    // Without API key in test env, returns honest unconfigured status (never fake vectors)
    const savedKey = process.env.EMBEDDING_API_KEY;
    delete process.env.EMBEDDING_API_KEY;
    try {
      const res = await generateKnowledgeEmbedding('test query');
      assert.equal(res.status, 'provider_unconfigured');
      assert.equal(res.vector, null);
    } finally {
      if (savedKey !== undefined) process.env.EMBEDDING_API_KEY = savedKey;
    }
  });

  it('retrieves strictly published English, Sinhala, and Tamil chunks with citations and version filters', () => {
    const chunks = makeFixtureChunks();

    const enHits = retrieveHybridKnowledge(chunks, 'National Identity Card dividend payments', {
      language: 'en',
      versionLabel: 'v2.0',
    });
    assert.ok(enHits.length >= 1);
    assert.ok(enHits.every((h) => h.citation.publicationStatus === 'published'));
    assert.ok(enHits.every((h) => !h.title.includes('Draft') && !h.title.includes('Old')));
    assert.equal(enHits[0].citation.versionLabel, 'v2.0');

    const siTokens = tokenizeMultilingual('ජාතික හැඳුනුම්පත බැංකු ගිණුම්');
    assert.ok(siTokens.length >= 3);
    const siHits = retrieveHybridKnowledge(chunks, 'ජාතික හැඳුනුම්පත බැංකු ගිණුම්', {
      language: 'si',
    });
    assert.equal(siHits.length, 1);
    assert.equal(siHits[0].language, 'si');

    const taHits = retrieveHybridKnowledge(chunks, 'தேசிய அடையாள அட்டை வங்கி கணக்கு', {
      language: 'ta',
    });
    assert.equal(taHits.length, 1);
    assert.equal(taHits[0].language, 'ta');
  });

  it('combines semantic cosine similarity with keyword overlap in hybrid ranking', () => {
    const a = chunkApprovedKnowledge({
      sourceKey: 'vec-a',
      title: 'Topic A',
      sourceType: 'broker_faq',
      language: 'en',
      versionLabel: 'v1.0',
      approvalStatus: 'published',
      content: 'General account fee overview.',
    })[0];
    a.embedding = [1, 0, 0, 0];

    const b = chunkApprovedKnowledge({
      sourceKey: 'vec-b',
      title: 'Topic B',
      sourceType: 'broker_faq',
      language: 'en',
      versionLabel: 'v1.0',
      approvalStatus: 'published',
      content: 'Dividend bank transfer schedule.',
    })[0];
    b.embedding = [0, 1, 0, 0];

    assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
    assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);

    const ranked = retrieveHybridKnowledge([a, b], 'overview', {
      language: 'en',
      queryEmbedding: [0.95, 0.05, 0, 0],
    });
    assert.equal(ranked[0].sourceKey, 'vec-a');
    assert.ok(ranked[0].semanticScore > 0.9);
  });

  it('reports Redis unconfigured honestly and falls back cleanly in distributed rate limiter', async () => {
    const savedUrl = process.env.UPSTASH_REDIS_REST_URL;
    const savedTok = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    try {
      const ping = await pingRedisRest();
      assert.equal(ping.configured, false);
      assert.equal(ping.reachable, false);
      assert.equal(ping.durableQueueImplemented, false);

      const key = `p08-test-${Date.now()}`;
      const r1 = await checkDistributedRateLimit(key, 2, 10_000);
      const r2 = await checkDistributedRateLimit(key, 2, 10_000);
      const r3 = await checkDistributedRateLimit(key, 2, 10_000);
      assert.equal(r1.backend, 'memory');
      assert.equal(r1.allowed, true);
      assert.equal(r2.allowed, true);
      assert.equal(r3.allowed, false);
      assert.ok(r3.retryAfterSeconds >= 1);
    } finally {
      if (savedUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = savedUrl;
      if (savedTok !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = savedTok;
    }
  });
});
