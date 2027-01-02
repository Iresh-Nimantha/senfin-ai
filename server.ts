import {registerApplicationFill} from './server/routes/application-fill';
import { registerPrivacy } from './server/routes/privacy';
import {privateChatValue} from './src/lib/onboarding/private-chat';
import { registerCustomerReview } from './server/routes/customer-review';
import { registerIntake } from './server/routes/intake';
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUTHORITATIVE_TABLES } from './src/lib/supabase/types';
import { chatRequestSchema } from './src/lib/validation/schemas';

import { probeGroqModels } from './server/agent/model-provider';
import { getSanitizedAgentEvents } from './server/agent/observability';
import { runSenfinAgentTurn } from './server/agent/orchestrator';
import { SENFIN_PERSONA_VERSION } from './server/agent/persona';
import type { AgentStreamEvent } from './server/agent/response-schema';
import { getRegisteredToolNames } from './server/agent/tool-registry';
import {
  consumeGuestMessageSlot,
  ensureGuestSessionForRequest,
  recordGuestAssistantMessage,
  rollbackGuestMessageSlot,
} from './server/auth/guest-session';
import { checkRateLimit } from './server/auth/rate-limit';
import { getOptionalAuthenticatedUser } from './server/auth/session';
import { evaluateProtectedAction } from './server/auth/verification-guard';
import { getServerConfig, validateStartup } from './server/config/env';
import { registerPhase04Routes } from './server/routes/phase04-routes';
import { registerPhase07Routes } from './server/routes/phase07-routes';
import { registerPhase09Routes } from './server/routes/phase09-routes';
import { registerPhase10Routes } from './server/routes/phase10-routes';
import {
  buildExtractionCapabilitiesSummary,
  registerPhase11Routes,
} from './server/routes/phase11-routes';
import { registerPhase12Routes } from './server/routes/phase12-routes';
import { registerPhase13Routes } from './server/routes/phase13-routes';
import { registerPhase14Routes } from './server/routes/phase14-routes';
import { registerPhase15Routes } from './server/routes/phase15-routes';
import { registerPhase16Routes } from './server/routes/phase16-routes';
import { registerPhase17Routes } from './server/routes/phase17-routes';
import { COMMUNICATION_ENGINE_VERSION } from './server/communication/types';
import { CONSENT_REGISTRY_VERSION } from './server/consent/types';
import {
  CORRECTION_ENGINE_VERSION,
  CORRECTION_RULESET_VERSION,
} from './server/corrections/types';
import { NOTIFICATION_ENGINE_VERSION } from './server/notifications/types';
import { QUESTIONNAIRE_RULES_VERSION } from './server/questionnaire/types';
import { RECONCILIATION_RULES_VERSION } from './server/reconciliation/types';
import { SUBMISSION_ENGINE_VERSION } from './server/submission/types';
import {
  VALIDATION_ENGINE_VERSION,
  VALIDATION_RULESET_VERSION,
} from './server/validation/types';
import { applySecurityHeaders } from './server/security/headers';
import { createSupabaseExpressClient } from './server/supabase/server-client';
import {
  AUTHORITATIVE_DOCUMENT_BUCKET,
  DOCUMENT_PIPELINE_VERSION,
} from './server/documents/types';
import { WORKFLOW_RULES_VERSION } from './server/workflow/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const config = getServerConfig();
  validateStartup(config);
  const app = express();
  const httpServer = createServer(app);

  app.set('trust proxy', 1);
  app.use(applySecurityHeaders);
  app.use('/api/intake', express.json({ limit: '140kb' }));
  app.use('/api/extraction/analyze-image', express.json({ limit: '16mb' }));
  app.use(express.json({ limit: '64kb' }));

  // Only serve the worker, bundled WASM and trained language files used for local OCR.
  const ocrAssets = {
    'worker.min.js': 'tesseract.js/dist/worker.min.js',
    'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
    ...Object.fromEntries(['eng', 'sin', 'tam'].map(lang => [
      lang + '.traineddata.gz', '@tesseract.js-data/' + lang + '/4.0.0/' + lang + '.traineddata.gz',
    ])),
  };
  for (const [name, asset] of Object.entries(ocrAssets)) {
    app.get('/ocr/' + name, (_req, res) => {
      res.sendFile(path.join(__dirname, 'node_modules', asset));
    });
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'senfin-ai-cds-onboarding-assistant',
      phase: 'phase-18',
    });
  });

  // Safe readiness probe exposing only boolean subsystem flags (never secrets or model IDs).
  app.get('/api/health/ready', (_req: Request, res: Response) => {
    const extCaps = buildExtractionCapabilitiesSummary();
    const ready = config.supabasePublishableKeyConfigured && config.groqConfigured;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      phase: 'phase-18',
      checks: {
        supabaseConfigured: config.supabasePublishableKeyConfigured,
        groqConfigured: config.groqConfigured,
        ocrEngineReady: extCaps.tesseractAvailable,
        liveOnboardingEnabled: config.liveOnboardingEnabled,
        documentUploadsEnabled: config.documentUploadsEnabled,
        directDatabaseAuditConnected: false,
      },
    });
  });

  // Safe capability flags only — zero secret values ever returned.
  app.get('/api/system/status', (_req: Request, res: Response) => {
    const extCaps = buildExtractionCapabilitiesSummary();
    res.json({
      framework: 'vite-react-express',
      phase: 'phase-18',
      workflowRulesVersion: WORKFLOW_RULES_VERSION,
      documentPipelineVersion: DOCUMENT_PIPELINE_VERSION,
      extractionPipelineVersion: extCaps.pipelineVersion,
      reconciliationRulesVersion: RECONCILIATION_RULES_VERSION,
      questionnaireRulesVersion: QUESTIONNAIRE_RULES_VERSION,
      validationEngineVersion: VALIDATION_ENGINE_VERSION,
      validationRulesetVersion: VALIDATION_RULESET_VERSION,
      consentRegistryVersion: CONSENT_REGISTRY_VERSION,
      submissionEngineVersion: SUBMISSION_ENGINE_VERSION,
      communicationEngineVersion: COMMUNICATION_ENGINE_VERSION,
      notificationEngineVersion: NOTIFICATION_ENGINE_VERSION,
      correctionEngineVersion: CORRECTION_ENGINE_VERSION,
      correctionRulesetVersion: CORRECTION_RULESET_VERSION,
      authoritativeDocumentBucket: AUTHORITATIVE_DOCUMENT_BUCKET,
      nextJsSupportedInRuntime: false,
      supabaseUrl: config.supabaseUrl,
      supabasePublishableKeyConfigured: config.supabasePublishableKeyConfigured,
      directDatabaseAuditConnected: false,
      groqConfigured: config.groqConfigured,
      groqModelConfigured: config.groqConfigured ? config.groqModel : null,
      groqFallbackModelConfigured: config.groqConfigured ? config.groqFallbackModel : null,
      groqVisionApproved: config.groqVisionApproved,
      externalAiApproved: extCaps.externalAiApproved,
      tesseractAvailable: extCaps.tesseractAvailable,
      availableOcrLanguages: extCaps.availableOcrLanguages,
      visionCapabilityStatus: extCaps.visionCapabilityStatus,
      aiAgentFramework: 'langchain-groq-native-tools',
      personaVersion: SENFIN_PERSONA_VERSION,
      aiMaxToolIterations: config.aiMaxToolIterations,
      aiRequestTimeoutMs: config.aiRequestTimeoutMs,
      liveOnboardingEnabled: config.liveOnboardingEnabled,
      documentUploadsEnabled: config.documentUploadsEnabled,
      extractionPipelineEnabled: extCaps.extractionPipelineEnabled,
      adaptiveFormsEnabled: true,
      validationEngineEnabled: true,
      submissionWorkflowEnabled: true,
      finalSubmissionEnabled: config.liveOnboardingEnabled,
      correctionWorkflowEnabled: true,
      communicationWorkflowEnabled: true,
      realtimeConfigured: config.supabasePublishableKeyConfigured,
      externalNotificationChannelsConfigured: false,
      externalCdsApiConnected: false,
      authoritativeTableCount: AUTHORITATIVE_TABLES.length,
      registeredToolNames: getRegisteredToolNames(),
      migrationDraftsCount: 15,
      configIssues: config.configIssues,
    });
  });

  // Development-only sanitized agent observability endpoint (never exposed in production)
  app.get('/api/dev/agent-diagnostics', async (req: Request, res: Response) => {
    if (config.nodeEnv === 'production') {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    const probe = req.query.probeModels === 'true' ? await probeGroqModels() : null;
    res.json({
      personaVersion: SENFIN_PERSONA_VERSION,
      groqConfigured: config.groqConfigured,
      groqModel: config.groqModel,
      groqFallbackModel: config.groqFallbackModel,
      modelProbe: probe,
      events: getSanitizedAgentEvents(40),
    });
  });

  // Register Phase 04 Auth/Profile/Guest, Phase 05 Phone Verification, Phase 07 Memory, Phase 09 Workflow, and Phase 10 Document routes
  registerIntake(app);
  registerCustomerReview(app);
  registerPrivacy(app);
  registerApplicationFill(app);
  registerPhase04Routes(app);
  app.use('/api/auth/phone', (_req, res) => res.status(410).json({ message: 'Phone OTP is disabled.' }));
  registerPhase07Routes(app);
  registerPhase09Routes(app);
  registerPhase10Routes(app);
  registerPhase11Routes(app);
  registerPhase12Routes(app);
  registerPhase13Routes(app);
  registerPhase14Routes(app);
  registerPhase15Routes(app);
  registerPhase16Routes(app);
  registerPhase17Routes(app);

  // Catch-all safety redirect if Supabase OAuth redirects back to /?code=... instead of /auth/callback.
  // Forwards once to the canonical server-side PKCE callback handler without exposing tokens or codes.
  app.get('/', (req: Request, res: Response, next) => {
    const hasOAuthCode = typeof req.query.code === 'string' && req.query.code.trim().length > 0;
    const hasOAuthError = typeof req.query.error === 'string' && req.query.error.trim().length > 0;
    if (!hasOAuthCode && !hasOAuthError) {
      next();
      return;
    }
    const qs = new URLSearchParams();
    for (const key of ['code', 'sb_flow_id', 'state', 'error', 'error_description', 'next'] as const) {
      const val = req.query[key];
      if (typeof val === 'string' && val.length > 0) {
        qs.set(key, val);
      }
    }
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(303, `/auth/callback?${qs.toString()}`);
  });

  // Real streaming + JSON-compatible LangChain.js + Groq AI chat endpoint
  app.post('/api/chat', async (req: Request, res: Response) => {
    const ipKey =
      String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const rate = checkRateLimit(`chat:${ipKey}`, 25, 60_000);
    if (!rate.allowed) {
      res.status(429).json({
        error: 'Too many chat messages sent in a short window. Please pause briefly.',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid chat request payload.',
        details: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }

    if (privateChatValue(parsed.data.message)) {
      res.status(400).json({error:'Use the private form for identifiers and codes.'});
      return;
    }
    parsed.data.history = parsed.data.history.filter(m=>!privateChatValue(m.content));
    const supabase = createSupabaseExpressClient(req, res);
    const user = await getOptionalAuthenticatedUser(supabase);
    const clientMessageId = parsed.data.clientMessageId?.trim() || `guest-u-${crypto.randomUUID()}`;
    const wantsStream = String(req.headers.accept || '').includes('text/event-stream');

    let reservedGuestSessionId: string | null = null;
    let guestStatusAfterReserve = null;

    if (!user) {
      const { rawId } = ensureGuestSessionForRequest(req, res);
      const reservation = consumeGuestMessageSlot(
        rawId,
        clientMessageId,
        parsed.data.conversationId,
        parsed.data.message,
      );
      if (!reservation.ok) {
        res.status(429).json({
          error:
            reservation.code === 'GUEST_LIMIT_REACHED'
              ? 'Guest message limit reached (3/3). Continue with Google to keep chatting and save your progress.'
              : 'This guest session is no longer active. Please refresh or sign in.',
          code: reservation.code,
          guest: reservation.status,
          retryable: false,
        });
        return;
      }
      if (!reservation.duplicate) {
        reservedGuestSessionId = rawId;
      }
      guestStatusAfterReserve = reservation.status;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeSseEvent = (event: AgentStreamEvent) => {
      if (!res.writableEnded) {
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      }
    };

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
    }

    try {
      const response = await runSenfinAgentTurn({
        payload: parsed.data,
        supabase,
        authUser: user,
        signal: abortController.signal,
        onEvent: wantsStream ? writeSseEvent : undefined,
      });

      if (reservedGuestSessionId) {
        recordGuestAssistantMessage(
          reservedGuestSessionId,
          response.messageId,
          parsed.data.conversationId,
          response.reply,
        );
      }

      if (wantsStream) {
        writeSseEvent({
          type: 'done',
          response,
          authenticated: Boolean(user),
          guest: guestStatusAfterReserve,
        });
        res.end();
      } else {
        res.json({
          ...response,
          authenticated: Boolean(user),
          guest: guestStatusAfterReserve,
        });
      }
    } catch (error) {
      const rolledBack = reservedGuestSessionId
        ? rollbackGuestMessageSlot(reservedGuestSessionId, clientMessageId)
        : guestStatusAfterReserve;
      const errObj = error as { message?: string; code?: string; retryable?: boolean };
      const message = errObj?.message || 'Unexpected server error while processing chat.';
      const code = errObj?.code || 'PROVIDER_ERROR';
      const retryable = errObj?.retryable ?? true;

      if (wantsStream) {
        writeSseEvent({
          type: 'error',
          error: message,
          code,
          retryable,
          guest: rolledBack,
        });
        res.end();
      } else {
        res.status(502).json({
          error: message,
          code,
          guest: rolledBack,
          retryable,
        });
      }
    }
  });

  // Explicitly block real onboarding submissions and document uploads until security gates clear.
  app.post('/api/onboarding/submit', (_req: Request, res: Response) => {
    if (!config.liveOnboardingEnabled) {
      res.status(403).json({
        error: 'Live CDS onboarding submission is disabled pending security remediation.',
        reason: 'Pending Supabase RLS, role grant, and schema security verification.',
      });
      return;
    }
    res.status(409).json({
      error: 'Use the authoritative application submission endpoint.',
      canonicalEndpoint: '/api/applications/:applicationId/submit',
      code: 'LEGACY_ENDPOINT_REPLACED',
    });
  });

  app.post('/api/documents/upload', async (req: Request, res: Response) => {
    const supabase = createSupabaseExpressClient(req, res);
    const user = await getOptionalAuthenticatedUser(supabase);
    let phoneVerified = false;
    if (supabase && user) {
      const { data: pRow } = await supabase
        .from('profiles')
        .select('phone_verified_at')
        .eq('id', user.id)
        .maybeSingle();
      phoneVerified = Boolean(
        (pRow as { phone_verified_at?: string | null } | null)?.phone_verified_at ||
          user.phone_confirmed_at,
      );
    }

    const decision = evaluateProtectedAction('upload_private_documents', {
      isAuthenticated: Boolean(user),
      phoneVerified,
      ownsApplication: false,
      applicationEditable: false,
      liveOnboardingEnabled: config.liveOnboardingEnabled,
      documentUploadsEnabled: config.documentUploadsEnabled,
    });
    if (!decision.allowed) {
      res.status(decision.httpStatus).json({
        error: decision.message,
        code: decision.reasonCode,
      });
      return;
    }
    res.status(409).json({
      error: 'Use the authoritative document upload-intent endpoint.',
      canonicalEndpoint: '/api/documents/upload-intent',
      code: 'LEGACY_ENDPOINT_REPLACED',
    });
  });

  // Ensure unknown API endpoints return JSON 404 instead of falling through to the SPA HTML shell.
  app.all('/api/*', (req: Request, res: Response) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      method: req.method,
      path: req.path,
      code: 'API_NOT_FOUND',
    });
  });

  if (process.env.VERCEL === '1') return app;

  // Mount Vite middleware in development, static dist in production.
  if (config.nodeEnv !== 'production') {
    const devServer = 'vite';
    const { createServer: createViteServer } = await import(devServer);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req: Request, res: Response, next) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/auth/callback')) {
          next();
          return;
        }
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(config.port, '0.0.0.0', () => {
    console.log(`Senfin AI CDS Onboarding Assistant listening on http://localhost:${config.port}`);
    if (config.configIssues.length > 0) {
      console.warn(`[config] Notice: ${config.configIssues.join(' ')}`);
    }
  });
  return app;
}

const server = startServer();
export default async function handler(req: Request, res: Response) {
  const app = await server;
  app(req, res);
}
if (process.env.VERCEL !== '1') server.catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
