// Run against the local app with Playwright installed. Never uses real credentials.
const { buildMinimalSyntheticPdf } = require('../server/extraction/evaluation.ts');
const { draftSchema } = require('../server/routes/intake.ts');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: process.env.SENFIN_BROWSER || 'msedge' });
  try {
    const viewport =
      process.env.SENFIN_TEST_DESKTOP === '1'
        ? { width: 1440, height: 900 }
        : { width: 390, height: 844 };
    const page = await browser.newPage({ viewport });
    await page.routeWebSocket(/.*/, () => {});
    page.setDefaultTimeout(20000);
    const owner = '11111111-1111-4111-8111-111111111111';
    let submitted = false;
    let attempts = 0;
    const application = '22222222-2222-4222-8222-222222222222';

  const raw = {
    residency: 'Resident',
    personal_account: 'Yes',
    existing_cds: 'No',
    matches_nic_address: 'Yes',
    tin_available: 'No',
    full_legal_name: 'Test Applicant',
    nic_number: '199000100001',
    date_of_birth: '1990-01-01',
    residential_address_line1: '12 First Road',
    residential_city: 'Colombo',
    correspondence_same_as_residential: 'same',
    bank_name: 'Test Bank',
    bank_branch: 'Central',
    account_holder_name: 'Test Applicant',
    dividend_bank_account: '001234567812345',
    employment_status: 'student',
    source_of_funds: 'Savings',
    tax_residency_outside_sl: 'no',
    pep_declaration: 'no',
    gender: 'male',
    nationality: 'Sri Lankan',
    branch_code: '001',
    account_type: 'Savings',
    investment_objective: 'Long-term savings',
    fatca_crs_obligations: 'no',
  };

    let state = { owner, revision: 1, payload: Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,{value, original:value, source:'Your answer', confirmed:true}])) };
    const guest = {
      sessionActive: false,
      acceptedCount: 0,
      remainingMessages: 5,
      limit: 5,
      limitReached: false,
    };
    const profile = {
      userId: owner,
      displayName: 'Test User',
      phoneVerified: false,
      emailVerified: true,
      preferredLanguage: 'en',
      email: 'test@example.invalid',
      phoneNumber: '+94000000000',
    };
    const context = {
      ...profile,
      authState: 'authenticated',
      isAuthenticated: true,
      uploadedDocumentTypes: [],
      confirmedFieldCategories: [],
      missingInformationCategories: [],
      suggestions: [],
    };
    page.on('pageerror', (e) => console.log(e.message));
    page.on('response', (r) => {
      if (r.url().includes('/ocr/')) console.log(r.status(), r.url());
    });
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== 'http://localhost:3000') return route.abort();
      if (!url.pathname.startsWith('/api/')) {
        const path = require('node:path');
        const file = path.resolve('dist', '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
        if (!file.startsWith(path.resolve('dist') + path.sep) || !require('node:fs').existsSync(file)) return route.abort();
        return route.fulfill({ path: file });
      }
      if (url.pathname === '/api/intake/analysis') {
        if (req.method() === 'GET') return route.fulfill({json:{enabled:true}});
        const data = req.postDataJSON();
        if (data.owner !== owner || !data.consent || data.pages.length !== 1) throw Error('Bad analysis request');
        aiCalls++;
        return route.fulfill({json:{suggestions:{}}});
      }
      if (url.pathname === '/api/intake' && req.method() === 'PUT') {
        state = req.postDataJSON();
        draftSchema.parse(state.payload);
        state.revision++;
      }
      if (url.pathname === '/api/intake/review') {
        if (req.method() === 'POST') {
          if (++attempts === 1) return route.fulfill({status:422,json:{
            issues:['Enter and confirm your Sri Lankan mobile number in Contact.'],
            advice:{field:'mobile_number',tip:'Check your contact details.'}
          }});
          const input = req.postDataJSON();
          if (input.consent !== 'senfin-review-v1' || input.documents.length !== 4 || input.draftRevision !== 1) throw Error('Invalid payload');
          submitted = true;
          return route.fulfill({json:{status:'submitted',revision:1}});
        }
        return route.fulfill({json:{status:'draft', revision:0, draftRevision:1, issues:[],
          email:profile.email, mobile:'0771234567',
          files:['nic_front','nic_back','bank_proof','selfie'].map((document_type,i)=>({document_type,id:crypto.randomUUID(),original_filename:i+'.jpg'}))}});
      }
      const json =
        {
          '/api/documents/capabilities': {documentUploadsEnabled:true},
          '/api/applications/current': {application:{id:application,status:'draft'},workflow:{rulesVersion:'v1',progress:{percentage:50,stages:[]}}},
          '/api/intake/inbox': {status:submitted?'submitted':'draft',notifications:[],messages:[]},
          '/api/auth/session': {
            authenticated: true,
            status: 'authenticated',
            supabaseAuthConfigured: true,
            profile,
            guest,
            configIssues: [],
          },
          '/api/assistant/context': { context, guest },
          '/api/intake': state,
          '/api/conversations': { conversations: [] },
        }[url.pathname] ?? {};
      return route.fulfill({ json });
    });
    const button = name => page.getByRole('button', {name, exact:true});
    await page.goto('http://localhost:3000/');
    await button('Continue your application').click();
    await button('Review before submitting').click();
    await page.getByText('Contact email · '+profile.email,{exact:true}).waitFor();
    await page.getByText('Mobile number · 0771234567',{exact:true}).waitFor();
    if (await button('Submit').isEnabled()) throw Error('Consent bypass');
    await page.getByRole('checkbox',{name:/I confirm that the information/}).check();
    await button('Submit').click();
    await page.getByText('Enter and confirm your Sri Lankan mobile number in Contact.').waitFor();
    if (await button('Submit').isEnabled()) throw Error('Missing fields did not block submission');
    await button('Back to editing').click();
    await button('Review before submitting').click();
    await page.getByRole('checkbox',{name:/I confirm that the information/}).check();
    await button('Submit').click();
    await page.getByText('Submitted for review', {exact:true}).waitFor();
    await button('Messages and review updates').click();
    await page.getByRole('heading',{name:'Senfin messages'}).waitFor();
    console.log('Verified contact preview, blocked submission, consent, submission, status and inbox');
  } catch (error) {
    console.error(error, (await browser.contexts()[0].pages()[0].locator('body').innerText()).slice(0,850));
    process.exitCode = 1;
  } finally { await browser.close(); }
})();
