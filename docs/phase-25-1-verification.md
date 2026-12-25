# Phase 25.1 implementation and verification

## Why the draft fell behind

Chat handled a limited set of single-field edits locally. Other requests could pass through to generated prose with no draft mutation. The inline questionnaire and preview could show another copy of the answers. The provider already verified some autosaves by revision, but a successful chat response did not establish that the requested values were committed. Older sessions also had no reliable signal to replace their copy.

## Changes

- **Draft API** — `server/routes/{intake,draft-store,draft-schema}.ts`. GET /api/intake reads the user's private draft and active Senfin application. POST /api/intake/prepare plans edits from the saved state. PATCH recomputes the plan and compares it to the exact approved fields, values and removals. PUT saves direct form changes. Both check caller, application, editability and revision. Writes use compare-and-set, verify the returned row and read it back with its payload. The server recalculates form status and invalidates user caches. The existing schema has one working draft per user. Submitted applications keep their own separate review snapshots.
- **Tools and assistant** — `src/lib/onboarding/{application-tools,draft-edits,intake,application,optional-answers,geography}.ts`, `server/agent/{orchestrator,response-validator}.ts`. The assistant routes supported edits to deterministic tools before model generation. Identification uses the form registry, multilingual labels and recent ordered fields. Confirmation runs on the server. Dependent answers, validation, pending items and progress derive from the draft. Authenticated generated prose goes through validation before display. Generated text cannot trigger writes. Personal lookups open current private answers without sending them to Groq.
- **Shared state** — `src/App.tsx`, `src/contexts/Intake.tsx`, `src/components/IntakePanel.tsx`, `src/lib/onboarding/draft-sync.ts`. The UI waits for an application.updated event with matching ID and successor revision, then fetches the authoritative answers again. A missing event or failed verification shows an error. Refresh, focus, same-browser broadcasts and periodic reads keep sessions aligned. Concurrent edits produce a conflict. Only revision, stage and sync time go in the user/application-scoped cache. Sign-out, session changes and deletion clear metadata.
- **Documents** — `src/components/documents/DocumentCollectionDialog.tsx`, `src/lib/documents/{scan,observed-fields,universal}.ts`, `server/extraction/{local-fields,prompts/extraction-prompts}.ts`. Local OCR, PDF rows and authorized structured extraction share canonical fields. Page numbers, originals, document references and conflicting alternatives travel with candidates. A holder name can suggest a name but cannot verify identity. Bank mailing addresses stay distinct from home addresses. Changed bank accounts require rechecking routing and ownership. Unrelated confirmations survive replacement.
- **Tests** — `tests/{phase20,phase23,phase25,phase251,bank-header,english-evidence}.test.ts` and `tests/phase251-staging.cjs`. Two older expectations that discarded printed occupation and a possible holder-name suggestion now check that neither becomes confirmed. This inventory includes work already present in the checkout.

## Automated checks

All 322 tests passed with zero skips. TypeScript, lint, the Vercel production build and git diff --check passed. The project lint command is also tsc --noEmit.

## Synthetic staging evidence

Chrome ran the production client build against a local Express server connected to the isolated staging Supabase project. Customer credentials used normal authenticated RLS access. The combined run passed A–L. Browser checks were repeated after tightening save validation. A separate database read verified revision 21 with the confirmed test city intact. No submission, CDS transmission or production deployment was performed.

| Check | Observed outcome |
| --- | --- |
| A | Private upload, finalization, preview and browser OCR returned holder, suggested name, mailing address, bank, branch and account number. |
| B | A supporting letter yielded name, NIC, occupation, employer and office address. |
| C–D | Chat confirmation persisted one occupation, then an occupation and employer together. The UI and cache advanced with the database. |
| E–F, I | Reload replaced an injected revision of 999999 and stale payload with server metadata. An independently signed-in browser session saw the saved occupation. |
| G | A direct input edit saved through PUT. Asking about occupation reopened the saved field. This verified private lookup, not a free-form model answer. |
| H | The harness injected a 500 at the server's database PATCH boundary. The API returned 503, the UI showed Save failed without a success message, and the database stayed unchanged. |
| J | A real replacement upload and OCR produced a new occupation. The harness invoked the application's reconciliation function in process and verified a conflict, invalidated confirmation and retained bank data. It did not click through the replacement dialog. |
| K | Cross-user PUT returned 403, RLS hid the draft from a second user, and stale revision PUT returned 409. |
| L | An authenticated PUT seeded a complete synthetic fixture. A chat edit changed the visible city and read-back while the application remained ready. |

## Reproduction and limits

Run `npm run build:vercel` first. With Chrome and Playwright available to Node, point SENFIN_STAGING_FILE at an ignored dotenv file with STAGING_SUPABASE_URL, STAGING_SUPABASE_PUBLISHABLE_KEY and STAGING_CUSTOMER_EMAIL/PASSWORD and STAGING_OTHER_EMAIL/PASSWORD. Set REBUILD_STAGING=1 and run `node --import tsx tests/phase251-staging.cjs`. This resets the designated synthetic fixture, replaces test files and leaves a complete synthetic draft. The harness restricts the host, checks the existing fixture and refuses to replace unrelated documents.

Staging originally permitted fixture upload but lacked the authenticated read needed for finalization. The following staging-only policy was applied. Production policy was unchanged.

```sql
create policy phase251_staging_read_own_fixture on storage.objects for select to authenticated using (
 bucket_id='cds-private-documents' and owner_id=(select auth.uid())::text
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and (storage.foldername(name))[2]='applications'
 and exists(select from public.onboarding_applications a where a.user_id=(select auth.uid()) and a.broker_code='senfin'
 and a.status='draft' and a.id::text=(storage.foldername(name))[3])
);
```

External Groq inference was not live-tested. The integration exercised actual browser OCR, authenticated tools and storage. Structured output grounding and model text guards were tested locally. Natural-language support uses known expressions, not arbitrary translation. Unknown or ambiguous answers require review. The geographic lookup covers exact matches in a subset of Colombo and Gampaha divisions from [Sri Lanka Department of Census and Statistics, Table 1.2](https://www.statistics.gov.lk/abstract2023/CHAP1/1.2.pdf). No nationwide approved town directory or separate occupation-category taxonomy was supplied. Existing employment categories and explicit sector evidence are used. Existing PDF limits and submission gates remain in force.
