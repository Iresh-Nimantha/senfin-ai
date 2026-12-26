import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { classifyProviderError } from '../server/agent/model-provider';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';
import { getServerConfig } from '../server/config/env';
import { buildSecurityHeaders } from '../server/security/headers';
import { AUTHORITATIVE_TABLES } from '../src/lib/supabase/types';

const ROOT = process.cwd();

describe('Phase 18 — Security Hardening & Production Readiness', () => {
  it('builds iframe-safe and OAuth-popup-safe security headers with HSTS in production only', () => {
    const devHeaders = buildSecurityHeaders('development');
    assert.equal(devHeaders['X-Content-Type-Options'], 'nosniff');
    assert.equal(devHeaders['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.equal(devHeaders['Cross-Origin-Resource-Policy'], 'same-site');
    assert.equal(devHeaders['Cross-Origin-Opener-Policy'], 'same-origin-allow-popups');
    assert.equal(devHeaders['X-Frame-Options'], undefined);
    assert.equal(devHeaders['Strict-Transport-Security'], undefined);

    const prodHeaders = buildSecurityHeaders('production');
    assert.equal(
      prodHeaders['Strict-Transport-Security'],
      'max-age=31536000; includeSubDomains',
    );
    assert.ok(prodHeaders['Content-Security-Policy']?.includes("frame-ancestors 'self'"));
    assert.ok(prodHeaders['Content-Security-Policy']?.includes("object-src 'none'"));
  });

  it('substitutes known retired Groq model llama-3.3-70b-versatile with openai/gpt-oss-120b', () => {
    const prev = process.env.GROQ_MODEL;
    process.env.GROQ_MODEL = 'llama-3.3-70b-versatile';
    try {
      const cfg = getServerConfig();
      assert.equal(cfg.groqModel, 'openai/gpt-oss-120b');
      assert.ok(cfg.configIssues.some((msg) => msg.includes('llama-3.3-70b-versatile')));
    } finally {
      if (prev === undefined) delete process.env.GROQ_MODEL;
      else process.env.GROQ_MODEL = prev;
    }
  });

  it('classifies Groq provider errors accurately for fallback and retry decisions', () => {
    assert.equal(classifyProviderError(new Error('404 model_not_found')).code, 'MODEL_NOT_FOUND');
    assert.equal(classifyProviderError(new Error('404 model_not_found')).retryable, false);
    assert.equal(classifyProviderError(new Error('429 Too Many Requests')).code, 'RATE_LIMIT');
    assert.equal(classifyProviderError(new Error('429 Too Many Requests')).retryable, true);
    assert.equal(classifyProviderError(new Error('Request timed out')).code, 'TIMEOUT');
    assert.equal(classifyProviderError(new Error('401 Invalid API key')).code, 'AUTH_ERROR');
    assert.equal(classifyProviderError(new Error('Operation aborted')).code, 'ABORTED');
    assert.equal(classifyProviderError(new Error('socket hang up')).code, 'NETWORK_ERROR');
  });

  it('keeps safe defaults for server configuration and feature gates', () => {
    const savedEnv = {
      GROQ_MODEL: process.env.GROQ_MODEL,
      GROQ_FALLBACK_MODEL: process.env.GROQ_FALLBACK_MODEL,
      ENABLE_LIVE_ONBOARDING: process.env.ENABLE_LIVE_ONBOARDING,
      ENABLE_DOCUMENT_UPLOADS: process.env.ENABLE_DOCUMENT_UPLOADS,
      ENABLE_EXTRACTION_PIPELINE: process.env.ENABLE_EXTRACTION_PIPELINE,
      DOCUMENT_EXTERNAL_AI_ENABLED: process.env.DOCUMENT_EXTERNAL_AI_ENABLED,
    };
    try {
      delete process.env.GROQ_MODEL;
      delete process.env.GROQ_FALLBACK_MODEL;
      delete process.env.ENABLE_LIVE_ONBOARDING;
      delete process.env.ENABLE_DOCUMENT_UPLOADS;
      delete process.env.ENABLE_EXTRACTION_PIPELINE;
      delete process.env.DOCUMENT_EXTERNAL_AI_ENABLED;

      const cfg = getServerConfig();
      assert.equal(cfg.groqModel, 'openai/gpt-oss-120b');
      assert.equal(cfg.groqFallbackModel, 'openai/gpt-oss-20b');
      assert.equal(cfg.liveOnboardingEnabled, false);
      assert.equal(cfg.documentUploadsEnabled, false);
      assert.equal(cfg.extractionPipelineEnabled, false);
      assert.equal(cfg.documentExternalAiEnabled, false);
      assert.equal(cfg.groqVisionModel, null);
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('documents all runtime environment variables in .env.example without real secrets', () => {
    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    const requiredVars = [
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'PORT',
      'APP_URL',
      'GROQ_API_KEY',
      'GROQ_MODEL',
      'GROQ_FALLBACK_MODEL',
      'ENABLE_LIVE_ONBOARDING',
      'ENABLE_DOCUMENT_UPLOADS',
      'ENABLE_EXTRACTION_PIPELINE',
      'DOCUMENT_EXTERNAL_AI_ENABLED',
      'SUPABASE_PHONE_OTP_EXPIRY_SECONDS',
      'EMBEDDING_PROVIDER',
      'UPSTASH_REDIS_REST_URL',
      'REDIS_URL',
      'CSP_FRAME_ANCESTORS',
    ];
    for (const v of requiredVars) {
      assert.ok(envExample.includes(`${v}=`), `.env.example missing ${v}`);
    }
    assert.ok(!/gsk_[A-Za-z0-9]{15,}/.test(envExample), 'Real Groq key pattern found in .env.example');
    assert.ok(!/eyJhbGciOi/.test(envExample), 'Real JWT pattern found in .env.example');
    assert.ok(!/service_role/i.test(envExample), 'service_role key reference found in .env.example');
  });

  it('maintains 22 ordered migrations with active RLS, revocations and policies on protected tables', () => {
    const migrationsDir = path.join(ROOT, 'supabase', 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    assert.equal(files.length, 22, `Expected 22 SQL migrations, got ${files.length}`);

    for (const file of files) {
      const rawSql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const activeSql = rawSql
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('--'))
        .join('\n');
      assert.ok(
        !/\bDROP\s+TABLE\s+(?!IF\s+EXISTS\s+temp)/i.test(activeSql),
        `Unexpected unguarded DROP TABLE in ${file}`,
      );
      if (/^00(11|12|13|14|15)_/.test(file)) {
        assert.match(activeSql, /ENABLE\s+ROW\s+LEVEL\s+SECURITY/i, `${file} must have active RLS`);
        assert.match(activeSql, /REVOKE\s+ALL\s+ON\s+TABLE/i, `${file} must revoke from PUBLIC/anon`);
        assert.match(activeSql, /CREATE\s+POLICY/i, `${file} must define active SELECT policies`);
      }
      if (file.startsWith('0022_')) {
        assert.match(activeSql, /ENABLE ROW LEVEL SECURITY/);
        assert.match(activeSql, /GRANT SELECT ON public.senfin_contact_supplements TO authenticated/);
        assert.match(activeSql, /broker_can_access\(application_id,'broker.review'\)/);
        assert.doesNotMatch(activeSql, /UPDATE public.application_details/i);
      }
      if (file.startsWith('0021_')) {
        assert.match(activeSql, /select trim\(email\) from auth.users where id=actor and email_confirmed_at is not null/);
        assert.match(activeSql, /'email_address','communication_method','account_holder_name'/);
        assert.match(activeSql, /draft->field_name->>'confirmed' is distinct from 'true'/);
        assert.match(activeSql, /revoke all on function public\.senfin_customer_submit.*from public,anon/i);
      }
      if (file.startsWith('0020_')) {
        assert.equal(activeSql.match(/^    '[a-z_]+'/gm)?.length, 24);
        assert.match(activeSql, /ENABLE ROW LEVEL SECURITY/);
        assert.match(activeSql, /FOR ALL TO anon, authenticated USING \(false\) WITH CHECK \(false\)/);
        assert.match(activeSql, /REVOKE ALL ON TABLE public\.%I FROM PUBLIC, anon, authenticated/);
      }
      if (file.startsWith('0019_')) {
        assert.match(activeSql, /enable row level security/i);
        assert.match(activeSql, /senfin_desk_is_manager\(\)/);
        assert.match(activeSql, /revoke all on function public\.senfin_publish_knowledge.*from public,anon/i);
      }
      if (file.startsWith('0018_')) {
        assert.match(activeSql, /enable row level security/i);
        assert.match(activeSql, /with check \(user_id=\(select auth.uid\(\)\)\)/i);
        assert.match(activeSql, /revoke all on function public\.senfin_customer_submit.*from public,anon/i);
        assert.match(activeSql, /revoke all on function public\.senfin_customer_reply.*from public,anon/i);
      }
      if (file.startsWith('0017_')) {
        assert.match(activeSql, /enable row level security/i);
        assert.match(activeSql, /with check \(user_id=\(select auth.uid\(\)\)\)/i);
      }
      if (file.startsWith('0016_')) {
        assert.match(activeSql, /ENABLE ROW LEVEL SECURITY/i);
        assert.match(activeSql, /FOREIGN KEY \(conversation_id,user_id\)/i);
        assert.match(activeSql, /WITH CHECK \(user_id = \(SELECT auth.uid\(\)\)\)/i);
      }
      if (file.startsWith('0013_')) {
        assert.match(activeSql, /prevent_submission_snapshot_mutation/i, '0013 must enforce snapshot immutability trigger');
      }
      if (file.startsWith('0015_')) {
        assert.match(activeSql, /prevent_correction_event_mutation/i, '0015 must enforce append-only event trigger');
      }
    }
  });

  it('ships installed Tesseract OCR language data for English, Sinhala, and Tamil', () => {
    for (const lang of ['eng', 'sin', 'tam']) {
      const dataDir = path.join(ROOT, 'node_modules', '@tesseract.js-data', lang);
      assert.ok(fs.existsSync(dataDir), `Missing @tesseract.js-data/${lang}`);
      const files = fs.readdirSync(dataDir, { recursive: true }).map(String);
      assert.ok(
        files.some((f) => f.includes(`${lang}.traineddata`)),
        `Missing traineddata archive for ${lang}`,
      );
    }
  });

  it('preserves authoritative schema count and 145 unique native agent tools', () => {
    assert.equal(AUTHORITATIVE_TABLES.length, 22);
    assert.equal(AGENT_TOOL_CATALOG.length, 145);
    assert.equal(new Set(AGENT_TOOL_CATALOG.map((t) => t.name)).size, 145);
    assert.equal(
      AGENT_TOOL_CATALOG.filter((t) => t.staffOnly).length,
      0,
      'Applicant tool catalog must not expose staff-only tools',
    );
  });

  it('contains zero unsafe DOM sinks or hardcoded secret patterns in server/ and src/', () => {
    const patterns = [
      /dangerouslySetInnerHTML/,
      /\beval\(/,
      /\bnew\s+Function\(/,
      /gsk_[A-Za-z0-9]{20,}/,
      /sb_secret_[A-Za-z0-9]{15,}/,
    ];
    const scanDir = (dir: string): string[] => {
      const hits: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          hits.push(...scanDir(full));
        } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
          const content = fs.readFileSync(full, 'utf8');
          for (const pattern of patterns) {
            if (pattern.test(content)) {
              hits.push(`${path.relative(ROOT, full)}: ${pattern}`);
            }
          }
        }
      }
      return hits;
    };
    const hits = [
      ...scanDir(path.join(ROOT, 'src')),
      ...scanDir(path.join(ROOT, 'server')),
    ];
    const serverEntry = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
    for (const pattern of patterns) {
      if (pattern.test(serverEntry)) hits.push(`server.ts: ${pattern}`);
    }
    assert.deepEqual(hits, []);
  });
});
