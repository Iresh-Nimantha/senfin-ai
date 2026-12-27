// Run against the local app with Playwright installed. Never uses real credentials.
const { buildMinimalSyntheticPdf } = require('../server/extraction/evaluation.ts');
const { draftSchema } = require('../server/routes/intake.ts');
const {prepareApplicationUpdate, confirmApplicationUpdate} = require('../src/lib/onboarding/application-tools.ts');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const viewport =
      process.env.SENFIN_TEST_DESKTOP === '1'
        ? { width: 1440, height: 900 }
        : { width: 390, height: 844 };
    const page = await browser.newPage({ viewport });
    await page.routeWebSocket(/.*/, () => {});
    page.setDefaultTimeout(20000);
    const owner = '11111111-1111-4111-8111-111111111111';
    let aiCalls = 0;
    let state = { owner, revision: 0, applicationId:null, editable:true, ready:false, payload: {} };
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
        if (data.consent !== true || data.owner !== owner || data.pages.length !== 1) throw Error('Bad analysis request');
        aiCalls++;
        return route.fulfill({json:{suggestions:{}}});
      }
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
      const json =
        {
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
    await button('Start my CDS application').waitFor();
    await button('Start my CDS application').click();
    await page.getByLabel('Occupation or role').fill('Software engineer');
    await page.getByRole('combobox', { name: /Employment status/ }).selectOption('employed');
    await button('Save introduction and add documents').click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(750);
    const composer = page.locator('textarea').first();
    await composer.fill('my birth day is 05/11/2002');
    await composer.press('Enter');
    await page.getByText('Proposed · 5 November 2002').waitFor();
    await button('Confirm and save').click();
    await page.waitForTimeout(800);
    if (state.payload.date_of_birth?.value !== '2002-11-05') throw Error('Date not persisted');
    await page.reload();
    await button('Continue your application').click();
    await button('Add documents').last().click();
    const pdf = buildMinimalSyntheticPdf([{ lines: ['Bank name: Test Bank','Account holder: Test Applicant','Account number: 0012345678'] }]);
    const upload = name => page.locator('input[aria-label="Bank statement"]').setInputFiles({name, mimeType:'application/pdf', buffer:pdf});
    const permission=page.getByRole('checkbox',{name:/Allow Groq/});
    if (await permission.isChecked()) throw Error('External analysis must default to off');
    await permission.check();
    await upload('bank.pdf');
    await page.getByText('Documents ready · 1 of 3').waitFor();
    if (aiCalls || await button('Scan all documents').count() && await button('Scan all documents').isEnabled()) throw Error('Partial scan allowed');
    const addCard = async (side, lines) => page.locator('input[aria-label="NIC (' + side + ')"]').setInputFiles({
      name: side + '.pdf', mimeType:'application/pdf', buffer:buildMinimalSyntheticPdf([{lines}]),
    });
    if (process.env.SENFIN_TEST_OCR === '1') {
      const photo = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1200;
        canvas.height = 650;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0,0,1200,650);
        ctx.fillStyle = 'black';
        ctx.font = '42px Arial';
        ['Full name: Test Applicant','NIC: 200231000001','DOB: 05/11/2002'].forEach((line,i)=>ctx.fillText(line,60,130+i*90));
        return canvas.toDataURL().split(',')[1];
      });
      await page.locator('input[aria-label="NIC (front)"]').setInputFiles({
        name:'front.png',mimeType:'image/png',buffer:Buffer.from(photo,'base64'),
      });
  
    } else {
      await addCard('front', ['Full name: Test Applicant','NIC: 200231000001','DOB: 05/11/2002']);
    }
    await page.getByText('Documents ready · 2 of 3').waitFor();
    await page.waitForTimeout(1100);
    if (state.payload.dividend_bank_account || state.payload.nic_number) throw Error('Premature scan');
    await addCard('back', ['Address: 12 Test Road, Kandy']);
    await page.getByRole('dialog').waitFor({state:'hidden',timeout:90000});
    if (state.payload.nic_number?.value !== '200231000001') throw Error('NIC missing');
    await page.getByText('Suggested from occupation').waitFor();
    const designation = page.getByText('Suggested from occupation').locator('../..');
    await designation.getByRole('button',{name:'Confirm',exact:true}).click();
    await page.waitForTimeout(700);
    if (!state.payload.designation?.confirmed || state.payload.designation.value !== 'Software engineer')
      throw Error('Role suggestion not saved');
    if (state.payload.dividend_bank_account?.value !== '0012345678') throw Error('Missing account');
    await page.reload();
    await button('Continue your application').click();
    await button('Add documents').last().click();
    await button('Replace Bank statement').waitFor();
    if (aiCalls !== 3) throw Error('Expected automatic analysis for each document');
    await permission.check();
    await upload('replacement.pdf');
    await page.getByRole('dialog').waitFor({state:'hidden',timeout:90000});
    if (aiCalls !== 4) throw Error('Expected exactly one analysis request');
    if (state.payload.date_of_birth.value !== '2002-11-05') throw Error('Lost correction');
    console.log('Verified occupation, date, batch scan, optional confirmation, reload and replacement');
  } catch (error) {
    console.error(error, (await browser.contexts()[0].pages()[0].locator('body').innerText()).slice(0,650));
    process.exitCode = 1;
  } finally { await browser.close(); }
})();
