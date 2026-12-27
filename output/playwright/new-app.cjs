// Run against the local app with Playwright installed. Never uses real credentials.
const { buildMinimalSyntheticPdf } = require('../../server/extraction/evaluation.ts');
const { draftSchema } = require('../../server/routes/intake.ts');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"], channel: process.env.SENFIN_BROWSER || 'msedge' });
  try {
    const viewport =
      process.env.SENFIN_TEST_DESKTOP === '1'
        ? { width: 1440, height: 900 }
        : { width: 390, height: 844 };
    const [mode]=process.argv.slice(2);
    const page = await browser.newPage({viewport:mode==='mobile'?{width:390,height:844}:{width:1440,height:960},reducedMotion:'reduce'});
    const {snap,btn,click}=require('./new-shared.cjs')(page);
    await page.routeWebSocket(/.*/, () => {});
    page.setDefaultTimeout(7000);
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
    full_legal_name: 'Iresh Silva',
    nic_number: '199000100001',
    date_of_birth: '1990-01-01',
    residential_address_line1: '12 First Road',
    residential_city: 'Colombo',
    correspondence_same_as_residential: 'same',
    bank_name: 'Test Bank',
    bank_branch: 'Central',
    account_holder_name: 'Iresh Silva',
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
    const guestView = mode==='guest';
    if(mode!=='full') state={owner,revision:0,payload:{},applicationId:null,editable:true,ready:false};
    const guest = {
      sessionActive: guestView,
      acceptedCount: 0,
      remainingMessages: 5,
      limit: 5,
      limitReached: false,
    };
    const profile = {
      userId: owner,
      displayName: 'Iresh Silva',
      phoneVerified: false,
      emailVerified: true,
      preferredLanguage: 'en',
      email: 'iresh@example.invalid',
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
      if(url.pathname.endsWith('/corrections'))return route.fulfill({json:{schemaStatus:'ok',requests:[{correctionRequestId:'sample',applicantVisibleExplanation:'Please check your residential address',correctionItems:[{applicantVisibleReason:'The address differs from the utility bill.',requiredAction:'Confirm which address is current.'}]}]}});
      if (url.pathname === '/api/intake/analysis') {
        if (req.method() === 'GET') return route.fulfill({json:{enabled:true}});
        const data = req.postDataJSON();
        if (data.owner !== owner || !data.consent || data.pages.length !== 1) throw Error('Bad analysis request');
        aiCalls++;
        return route.fulfill({json:{suggestions:{}}});
      }
      if(url.pathname==='/api/chat'){
        const {handleChatTurn}=require('../../server/agent/orchestrator.ts');
        const {chatRequestSchema}=require('../../src/lib/validation/schemas.ts');
        const response=await handleChatTurn(chatRequestSchema.parse(req.postDataJSON()));
        const events=[{type:'token',delta:response.reply},{type:'sources',sources:response.sources},{type:'suggestions',suggestions:response.suggestions},{type:'done',response}];
        return route.fulfill({contentType:'text/event-stream',body:events.map(e=>'event: '+e.type+'\ndata: '+JSON.stringify(e)+'\n\n').join('')});
      }
      const {prepareApplicationUpdate,confirmApplicationUpdate}=require('../../src/lib/onboarding/application-tools.ts');
      if (url.pathname === '/api/intake/prepare') {
        const data=req.postDataJSON();
        return route.fulfill({json:{...prepareApplicationUpdate(data.text,state.payload,data.context),revision:state.revision,applicationId:null}});
      }
      if (url.pathname === '/api/intake' && ['PATCH','PUT'].includes(req.method())) {
        const data=req.postDataJSON();
        if(data.revision!==state.revision || data.owner!==owner) return route.fulfill({status:409});
        state.payload=draftSchema.parse(req.method()==='PUT'?data.payload:
          confirmApplicationUpdate(state.payload,prepareApplicationUpdate(data.text,state.payload,data.context).changes));
        state.revision++;
        const event={type:'application.updated',revision:state.revision,applicationId:null};
        return route.fulfill({contentType:'text/event-stream',body:'event: application.updated\ndata: '+JSON.stringify(event)+'\n\n'});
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
          '/api/applications/current': mode!=='full'?{}:{application:{id:application,status:'draft'},workflow:{rulesVersion:'v1',progress:{percentage:50,stages:[]}}},
          '/api/intake/inbox': {status:submitted?'submitted':'draft',notifications:[],messages:submitted?[{id:'sample',sender_kind:'staff',created_at:'2026-12-26T07:00:00Z',message_body:'Thank you for submitting your application. We will contact you here if we need more information.'}]:[]},
          '/api/auth/session': guestView?{authenticated:false,status:'guest',profile:null,guest,supabaseAuthConfigured:true,configIssues:[]}:{
            authenticated: true,
            status: 'authenticated',
            supabaseAuthConfigured: true,
            profile,
            guest,
            configIssues: [],
          },
          '/api/assistant/context': guestView?{context:{...context,authState:'guest',isAuthenticated:false,displayName:null},guest}:{ context, guest },
          '/api/intake': state,
          '/api/conversations': { conversations: [] },
        }[url.pathname] ?? {};
      return route.fulfill({ json });
    });
    const button = name => page.getByRole('button', {name, exact:true});
    await page.goto('http://localhost:3000/');
    await page.waitForTimeout(650);
    const send=async text=>{const box=page.locator('textarea').first(); await box.fill(text);await box.press('Enter');await page.waitForTimeout(850)};
    const esc=async()=>{await page.keyboard.press('Escape');await page.waitForTimeout(400)};
    if(mode==='guest'){
      await snap('guest');await page.getByRole('button',{name:/sign in/i}).first().click();await snap('signin');
    }else if(mode==='home'){
      await snap('home');await click('Settings');await snap('profile');await click('Appearance');await snap('appearance');await click('Memory & privacy');await snap('privacy');
    }else if(mode==='start'){
      await click('Start my CDS application'); await snap('intro');
      await page.getByLabel('Occupation or role').fill('Software engineer');await page.getByRole('combobox',{name:/Employment status/}).selectOption('employed');await click('Save introduction and add documents');await page.getByRole('dialog').waitFor();await snap('documents');await esc();
      await send('my birth day is 05/11/2002');await snap('proposal');
    }else if(mode==='mobile'){
      await snap('m-home');await click('Open navigation menu');await snap('m-menu');await esc();await click('Start my CDS application');await snap('m-intro');
    }else if(mode==='chat'){
      await send('What is a dividend?');await snap('chat');
      await send('Can you write a cake recipe?');await snap('scope');
    }else if(mode==='full'){
      await click('Continue your application');await snap('form');await click('Review before submitting');await snap('review');
      const consent=page.getByRole('checkbox',{name:/I confirm that the information/});await consent.check();await snap('consent');await click('Submit');await snap('validation');await click('Back to editing');await click('Review before submitting');await consent.check();await click('Submit');await snap('submitted');await click('Messages and review updates');await snap('inbox');await click('Correction requests');await snap('corrections');
    }
  }catch(e){console.log(e.message.slice(0,400))}
  finally{await browser.close()}
})();