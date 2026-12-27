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
    page.setDefaultTimeout(6500);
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
          '/api/documents/capabilities': {documentUploadsEnabled:false},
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
    const align=async loc=>{await page.waitForTimeout(350);await loc.first().evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));await page.waitForTimeout(260)};
    const panel=async id=>{await align(page.getByRole('region'));await snap(id)};
    if(mode==='full'){
      await click('Continue your application');await panel('form');
      const group=async(name,id)=>{
        const sum=page.locator('summary').filter({hasText:new RegExp('^'+name,'i')}).first();
        if(!await sum.count())return;
        if(!await sum.evaluate(el=>el.parentElement.open))await sum.click();
        await align(sum);await snap(id);
      };
      await group('Document checklist','checklist');
      for(const key of ['personal','residential address','bank','employment','financial','tax tin','compliance','account','contact','investment','broker']) await group(key,'form-'+key.replace(' ','-'));
      await click('Review before submitting');await panel('review');
    }else if(mode==='more'){
      await click('Notifications');await page.getByRole('tab',{name:'Preferences'}).click();await snap('notify-prefs');await esc();
      await send('What is a dividend?');await page.getByRole('button',{name:/Options for/}).first().click();await snap('thread');await esc();
      await page.getByRole('button',{name:/Options for/}).first().click();await page.getByRole('menuitem',{name:/Delete/i}).first().click();await snap('delete-chat');
    }else if(mode==='settings'){
      await click('Open account menu');await snap('account');await esc();
      await click('Notifications');await snap('notifications');await esc();
      await click('Settings');await page.getByRole('tab',{name:'Appearance'}).click();await snap('appearance');await page.getByRole('tab',{name:'Memory & privacy'}).click();await snap('privacy');await esc();
      await click('Help & support');await snap('help');await click('Security status');await snap('security');
    }else if(mode==='lang'){
      await click('සිංහල');await snap('sinhala');await click('தமிழ்');await snap('tamil');await click('English');
      await click('Settings');await page.getByRole('tab',{name:'Appearance'}).click();await page.getByRole('button',{name:/Dark/i}).first().click();await esc();await snap('dark');
    }else{
      await click('Start my CDS application');await page.getByLabel('Occupation or role').fill('Software engineer');await page.getByRole('combobox',{name:/Employment status/}).selectOption('employed');
      await panel('intro-filled');await click('Save introduction and add documents');await page.getByRole('dialog').waitFor();await snap('documents');
      for(const side of ['front','back']){
       await click('Take photo for NIC ('+side+')');await btn('Take photo').waitFor();await page.waitForTimeout(1200);await snap('camera-'+side);
       await click('Take photo');await btn('Use photo').waitFor();await snap('captured-'+side);await click('Retake');await btn('Take photo').waitFor();await click('Cancel');await page.waitForTimeout(450);
      }
      const upload=async(label,name,lines)=>page.locator('input[aria-label="'+label+'"]').setInputFiles({name,mimeType:'application/pdf',buffer:buildMinimalSyntheticPdf([{lines}])});
      await upload('Bank statement','bank.pdf',['Bank name: Test Bank','Account holder: Iresh Silva','Account number: 0012345678']);await page.waitForTimeout(650);await snap('partial');await click('Preview bank.pdf');await snap('preview');await esc();
      await upload('NIC (front)','front.pdf',['Full name: Iresh Silva','NIC: 200231000001','DOB: 05/11/2002']);await page.waitForTimeout(550);
      await upload('NIC (back)','back.pdf',['Address: 12 Test Road, Kandy']);
      await page.getByText(/Analyzing ·/).first().waitFor({timeout:3000}).then(()=>page.screenshot({path:'docs/phase28/scan.png'})).catch(()=>{});await page.getByRole('dialog').waitFor({state:'hidden',timeout:45000});await page.waitForTimeout(1200);await panel('extracted');
      const src=page.locator('summary').filter({hasText:'Source details'}).first();
      await src.click();await align(page.getByText(/Next detail/));await snap('source');
      await send('මගේ නම ඉරේෂ් සිල්වා');await panel('proposal');
      await send('Review my bank details');await panel('bank');
      await send('Review my address');await panel('address');await page.getByRole('button',{name:'Review',exact:true}).first().click();await snap('edit-evidence');
    }
  }catch(e){console.log(e.message.slice(0,360));const p=browser.contexts()[0]?.pages()[0];if(p)await require('./new-shared.cjs')(p).snap('debug-'+process.argv[2]);}
  finally{await browser.close()}
})();