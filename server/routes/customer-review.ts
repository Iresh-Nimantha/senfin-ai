import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { requireAuthenticatedCaller, AuthorizationError } from '../auth/session';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { getServerConfig } from '../config/env';
import { applicationForm } from '../../src/lib/onboarding/application';
import { draftSchema } from './intake';
import { invalidateUserCaches } from '../memory/cache';
import { checkSubmission } from './submission-check';

const uuid = z.string().uuid();
async function reviewAdvice(language: 'en' | 'si' | 'ta', form: ReturnType<typeof applicationForm>, missing: string[] = [], target?:string) {
  const config = getServerConfig();
  const rows = target ? form.rows.filter(row=>row.key === target) : form.pending.slice(0,30);
  const checks = rows.map(row => ({
    field: row.key,
    reason: row.issue || (row.status === 'Missing' ? 'Missing' : row.status),
  }));
  for (const field of missing) checks.push({field,reason:'Missing'});
  if (!checks.length || !config.groqConfigured) return null;
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(6500),
      headers: {Authorization: 'Bearer ' + config.groqApiKey, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        model: config.groqModel, temperature: 0, max_tokens: 180,
        response_format: {type: 'json_object'},
        messages: [
          {role: 'system', content: `Help a Senfin applicant complete their CDS form. Choose one supplied field to address first. Return JSON with field and tip. Keep the field key unchanged and registration values in English. Give one short ${{ en: 'English', si: 'Sinhala', ta: 'Tamil' }[language]} instruction on where to find or how to format the answer. Never guess personal information, answer declarations or request sensitive data in chat.`},
          {role: 'user', content: JSON.stringify(checks)},
        ],
      }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    const advice = z.object({field: z.string(), tip: z.string().trim().min(1).max(260)})
      .parse(JSON.parse(result.choices[0].message.content));
    return checks.some(check => check.field === advice.field) ? {...advice, language} : null;
  } catch { return null; }
}
const submission = z.object({
  application: uuid,
  draftRevision: z.number().int().positive(),
  revision: z.number().int().nonnegative(),
  documents: z.array(uuid).min(4).max(20),
  consent: z.literal('senfin-review-v1'),
}).strict();

export function registerCustomerReview(app: Express) {
  const handle = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const fail = (code: number, message: string) => res.status(code).json({ message });
    try {
      if (req.method !== 'GET' && !isTrustedMutationOrigin(req.headers.origin))
        return fail(403, 'Invalid origin.');
      const db = createSupabaseExpressClient(req, res);
      const caller = await requireAuthenticatedCaller(db);
      if (!db || !caller.emailVerified) return fail(403, 'Sign in with a verified email.');
      const user = caller.userId;
      const locale = req.acceptsLanguages('en', 'si', 'ta');
      const language = locale === 'si' || locale === 'ta' ? locale : 'en';
      const application = req.method === 'GET' ? req.query.application : req.body?.application;
      if (!uuid.safeParse(application).success) return fail(400, 'Select your application.');
      const record = await db.from('onboarding_applications').select('id,status,updated_at,submitted_at')
        .eq('id', application).eq('user_id', user).eq('broker_code', 'senfin').single();
      if (record.error) return fail(404, 'Application unavailable.');
      const current = record.data;
      if (req.path.endsWith('/advice')) {
        const draft = await db.from('senfin_applicant_drafts').select('payload,revision').eq('user_id',user).single();
        if (draft.error || draft.data.revision !== req.body.draftRevision)
          return fail(409, 'Refresh your latest draft.');
        const form = applicationForm(draftSchema.parse(draft.data.payload));
        const target = req.body.field;
        if (target !== undefined && !form.rows.some(r=>r.key === target)) return fail(400,'Select an application field.');
        const advice = await reviewAdvice(language, form, [], target);
        return res.json({advice, revision: draft.data.revision});
      }
      if (req.path.endsWith('/reply')) {
        const reply = z.object({ body: z.string().trim().min(1).max(4000), requestId: uuid }).safeParse(req.body);
        if (!reply.success) return fail(400, 'Enter a message of up to 4,000 characters.');
        const result = await db.rpc('senfin_customer_reply', {
          target: application, body: reply.data.body, request_id: reply.data.requestId,
        });
        if (result.error) return fail(409, 'Replies require an assigned Senfin reviewer. Check the conversation before retrying.');
        return res.json({ id: result.data });
      }
      if (req.path.endsWith('/read')) {
        const event = z.object({ id: z.string().min(1).max(120), archived: z.boolean() }).safeParse(req.body);
        if (!event.success) return fail(400, 'Invalid notification.');
        const result = await db.from('senfin_customer_receipts').upsert({
          user_id: user, event_key: event.data.id, archived: event.data.archived,
        });
        if (result.error) throw Error();
        return res.json({ saved: true });
      }
      if (req.path.endsWith('/inbox')) {
        const [messages, receipts, decisions] = await Promise.all([
          db.from('broker_messages').select('id,sender_kind,message_body,created_at')
            .eq('application_id', application).order('created_at', {ascending:false}).limit(100),
          db.from('senfin_customer_receipts').select('event_key,archived').eq('user_id', user),
          db.from('broker_decision_requests').select('id,decision,request_status,created_at')
            .eq('application_id', application).order('created_at', {ascending:false}).limit(20),
        ]);
        if (messages.error || receipts.error || decisions.error) throw Error();
        const seen = new Map(receipts.data.map(row => [row.event_key, row.archived]));
        const events = messages.data.filter(m => m.sender_kind === 'staff').map(m => ({
          id: m.id, title: 'Message from Senfin', body: m.message_body, date: m.created_at,
        }));
        if (current.submitted_at) events.push({
          id: application + ':' + current.status, title: 'Application update',
          body: current.status === 'submitted' ? 'Submitted for Senfin review' : current.status.replaceAll('_',' '),
          date: current.updated_at,
        });
        for (const decision of decisions.data) events.push({
          id: decision.id + ':' + decision.request_status, title: 'Review update',
          body: decision.decision.replaceAll('_',' ') + ' · ' + decision.request_status, date: decision.created_at,
        });
        return res.json({ messages: messages.data.reverse(), status: current.status,
          notifications: events.sort((a,b) => b.date.localeCompare(a.date)).map(event => ({
            ...event, read: seen.has(event.id), archived: seen.get(event.id) ?? false,
          })) });
      }
      const config = getServerConfig();
      if (!config.liveOnboardingEnabled || !config.documentUploadsEnabled)
        return fail(409, 'Broker review is currently unavailable.');
      const [saved, files, draft] = await Promise.all([
        db.from('application_details').select('revision,answers').eq('application_id', application).eq('user_id', user).maybeSingle(),
        db.from('senfin_documents').select('id,document_type,status,original_filename')
          .eq('application_id', application).eq('owner_user_id', user).neq('status','rejected').order('id'),
        db.from('senfin_applicant_drafts').select('payload,revision').eq('user_id', user).single(),
      ]);
      if (saved.error || files.error || draft.error) throw Error();
      const phone = caller.user.phone_confirmed_at && caller.user.phone
        ? '+' + caller.user.phone.replace(/^\+/, '') : null;
      const {form, details, issues} = checkSubmission(draftSchema.parse(draft.data.payload),caller.email,phone);
      const revision = saved.data?.revision ?? 0;
      const required = ['nic_front','nic_back','bank_proof','selfie'];
      if (form.details.matches_nic_address === 'No') required.push('address_proof');
      const missing = required.filter(type => !files.data.some(file => file.document_type === type));
      issues.push(...missing.map(type => 'Upload ' + type.replaceAll('_',' ')));
      if (form.details.residency !== 'Resident' ||
          form.details.personal_account !== 'Yes' || form.details.existing_cds !== 'No')
        issues.push('This review channel supports new resident individual accounts.');
      if (files.data.some(file => !['queued','processed','uploaded'].includes(file.status)))
        issues.push('Resolve the flagged documents before submitting.');
      if (Object.keys(saved.data?.answers ?? {}).some(key => key !== '_rulesVersion' && !Object.hasOwn(details,key)))
        issues.push('Check additional saved answers with Senfin before replacing them.');
      const adviceFields = ['communication_method','mobile_number','email_address'].filter(key =>
        !details[key] && !(key === 'mobile_number' && details.verified_phone_number));
      if (req.method === 'GET') return res.json({
        revision, draftRevision: draft.data.revision, files: files.data, issues, status: current.status,
        email: details.email_address, mobile: details.mobile_number ?? details.verified_phone_number,
        advice: issues.length ? await reviewAdvice(language, form,adviceFields) : null,
      });
      const parsed = submission.safeParse(req.body);
      if (!parsed.success) return fail(400, 'Review all sections and confirm your declarations.');
      if (parsed.data.draftRevision !== draft.data.revision || parsed.data.revision !== revision ||
          parsed.data.documents.length !== files.data.length ||
          parsed.data.documents.some((id,index) => files.data[index].id !== id))
        return fail(409, 'Your answers or documents changed. Review the latest application before submitting.');
      if (!form.canSaveToBroker || issues.length) return res.status(422).json({
        message: 'Complete the highlighted answers before submitting.', issues,
        advice: await reviewAdvice(language, form,adviceFields),
      });
      const result = await db.rpc('senfin_customer_submit', {
        target: application, draft_revision: parsed.data.draftRevision, expected_revision: parsed.data.revision,
        details, document_ids: parsed.data.documents, consent_version: parsed.data.consent,
      });
      if (result.error) return fail(409, 'Submission could not be confirmed. Refresh the application and check its status.');
      const [check, stored] = await Promise.all([
        db.from('onboarding_applications').select('status,submitted_at')
          .eq('user_id',user).eq('id',application).single(),
        db.from('application_details').select('answers,revision').eq('application_id',application)
          .eq('user_id',user).single(),
      ]);
      if (check.error || !check.data.submitted_at || stored.error || stored.data.revision !== result.data ||
          Object.keys(details).some(key => stored.data.answers?.[key] !== details[key])) throw Error();
      await invalidateUserCaches(user);
      return res.json({ status: check.data.status, revision: result.data });
    } catch (error) {
      return fail(error instanceof AuthorizationError ? error.statusCode : 503, 'Unable to verify the shared record. Refresh before retrying.');
    }
  };
  app.get('/api/intake/review',handle);
  app.post('/api/intake/review',handle);
  app.get('/api/intake/inbox',handle);
  app.post('/api/intake/reply',handle);
  app.post('/api/intake/read',handle);
  app.post('/api/intake/advice',handle);
}
