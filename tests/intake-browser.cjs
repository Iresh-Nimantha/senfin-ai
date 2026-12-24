// Run against the local app with Playwright installed. Never uses real credentials.
const { buildMinimalSyntheticPdf } = require('../server/extraction/evaluation.ts');
const { draftSchema } = require('../server/routes/intake.ts');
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
    page.setDefaultTimeout(12000);
    const owner = '11111111-1111-4111-8111-111111111111';
    let state = { owner, revision: 0, payload: {} };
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
      phoneVerified: true,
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
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname === '/api/intake' && req.method() === 'PUT') {
        state = req.postDataJSON();
        draftSchema.parse(state.payload);
        state.revision++;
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
    try {
      const journeyStart = Date.now();
      await page.goto('http://localhost:3000/');
      const button = (name) => page.getByRole('button', { name, exact: true });
      await button('Start my CDS application').waitFor();
      const composer = page.locator('textarea').first();
      await composer.fill('I am a student');
      await composer.press('Enter');
      await button('Discard').click();
      if (Object.keys(state.payload).length) throw Error('Discarded introduction saved');
      await composer.fill('OTP 123456');
      await composer.press('Enter');
      await page.getByText(/Message held/).waitFor();
      await button('Clear').click();
      await button('Start my CDS application').click();
      await page
        .getByLabel('Introduction')
        .fill(
          'I work as a software engineer at a private company in Colombo. I want to invest some of my salary for long-term savings.',
        );
      await button('Save introduction and add documents').click();
      const base64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 1200;
        c.height = 650;
        const g = c.getContext('2d');
        g.fillStyle = 'white';
        g.fillRect(0, 0, 1200, 650);
        g.fillStyle = 'black';
        g.font = '42px Arial';
        ['Full name: Test Applicant', 'NIC: 199000100001', 'DOB: 1990-01-01'].forEach((t, i) =>
          g.fillText(t, 60, 130 + 90 * i),
        );
        return c.toDataURL().split(',')[1];
      });
      await page.locator('input[aria-label="NIC (front)"]').setInputFiles({
        name: 'test.png',
        mimeType: 'image/png',
        buffer: Buffer.from(base64, 'base64'),
      });
      if (viewport.width>1000) {
        await button('Submit & Analyze').click();
        await page.getByText(/Please don't leave/).waitFor();
        const toggle=page.getByRole('dialog').locator('button[aria-expanded]').first();
        await toggle.click();
        if(await toggle.getAttribute('aria-expanded')!=='false')throw Error('Timeline collapse');
        await toggle.click();
        await page.reload();
        await button('Continue your application').click();
        await button('Add documents').last().click();
        await page.getByText(/previous local scan was interrupted/).waitFor();
        await page.locator('input[aria-label="NIC (front)"]').setInputFiles({
          name:'test.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')
        });
        console.log('interruption and retry');
      }
      const start = Date.now();
      await button('Submit & Analyze').click();
      await page.getByText(/Please don't leave/).waitFor();
      await page.getByRole('dialog').waitFor({state:'hidden',timeout:30000});
      await button('Add documents').last().click();
      console.log('ms', Date.now() - start);
      await page.waitForTimeout(700);
      console.log('fields', Object.keys(state.payload));
      if (state.payload.nic_number?.value !== '199000100001' || !state.payload.occupation)
        throw Error('Wrong extraction');

      const pdf = buildMinimalSyntheticPdf([
        {
          lines: [
            'Bank name: Test Bank',
            'Branch: Central',
            'Account holder: Test Applicant',
            'Account number: 0012345678',
            'Currency: LKR',
          ],
        },
      ]);
      await page
        .locator('input[aria-label="Bank statement"]')
        .setInputFiles({ name: 'bank.pdf', mimeType: 'application/pdf', buffer: pdf });
      const pdfStart = Date.now();
      await button('Submit & Analyze').click();
      await page.getByRole('dialog').waitFor({state:'hidden'});
      await button('Add documents').last().click();
      await page
        .getByText(/5 fields found|Partial scan/)
        .last()
        .waitFor();
      await button('Preview bank.pdf').click();
      await page.getByRole('img',{name:'bank.pdf',exact:true}).waitFor();
      await page.keyboard.press('Escape');
      await page
        .getByLabel('Replace bank.pdf')
        .setInputFiles({ name: 'bank-replacement.pdf', mimeType: 'application/pdf', buffer: pdf });
      await page.getByText(/Replacement selected/).waitFor();
      await button('Submit & Analyze').click();
      await page.getByLabel('Remove bank.pdf', { exact: true }).waitFor({ state: 'hidden' });
      await page.getByRole('dialog').waitFor({state:'hidden'});
      await page.locator('summary').filter({ hasText: 'Bank details' }).click();
      await button('Show and edit account number').click();
      const bank = page.locator('input[value="0012345678"]');
      await bank.waitFor();
      console.log('bank ms', Date.now() - pdfStart);

      await bank.fill('0012345679');
      await page
        .locator('input[value="0012345679"]')
        .locator('xpath=ancestor::section[1]')
        .getByRole('button', { name: 'Confirm', exact: true })
        .click();
      await page.waitForTimeout(700);
      if (
        !state.payload.dividend_bank_account?.confirmed ||
        state.payload.dividend_bank_account.value !== '0012345679'
      )
        throw Error('confirmation failed');
      console.log(
        'bank',
        state.payload.bank_name?.value,
        state.payload.account_holder_name?.value,
        state.payload.bank_branch?.value,
      );
      if (await page.locator('main').evaluate((el) => el.scrollWidth > el.clientWidth + 1))
        throw Error('Overflow');
      await page.reload();
      await button('Continue your application').click();
      await page.locator('summary').filter({ hasText: 'Bank details' }).click();
      await page.getByLabel('Account number ending 5679').waitFor();
      console.log('recovered');
      await button('Close').click();
      await composer.fill('Change my occupation to Senior Software Engineer.');
      await composer.press('Enter');
      await page.getByRole('heading', { name: 'Confirm your change' }).waitFor();
      if (state.payload.occupation.value !== 'software engineer')
        throw Error('Change was saved before confirmation');
      await button('Confirm and save').click();
      await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor();
      if (state.payload.occupation.value !== 'Senior Software Engineer')
        throw Error('Chat change did not persist');
      await page.reload();
      await button('Continue your application').click();
      await page.locator('summary').filter({ hasText: 'Work and investment' }).click();
      await page.locator('input[value="Senior Software Engineer"]').waitFor();
      await button('Close').click();
      await composer.fill('What information is missing?');
      await composer.press('Enter');
      await page.getByRole('heading', { name: 'What’s still needed' }).waitFor();
      await button('Close').click();
      await composer.fill('Continue my registration');
      await composer.press('Enter');
      const card = page.locator('section[aria-labelledby="intake-heading"]');
      await card.getByRole('heading', { name: 'One more detail' }).waitFor();
      if ((await card.locator('input, textarea, select, [role=group]').count()) !== 1)
        throw Error('Expected one question');
      if (await card.getByRole('heading').evaluate((el) => document.activeElement !== el))
        throw Error('Focus did not move to the question');
      const address = card.getByRole('textbox', { name: 'Residential street address' });
      await address.fill('12 First Road');
      if ((await address.inputValue()) !== '12 First Road')
        throw Error('Question changed while editing');
      await card.getByRole('button', { name: 'Confirm and continue', exact: true }).click();
      await address.waitFor({ state: 'hidden' });
      console.log(
        'resumed and confirmed one question',
        viewport,
        'journey ms',
        Date.now() - journeyStart,
      );
      const confirmedFixture = {
        full_legal_name:'Test Applicant',nic_number:'199000100001',date_of_birth:'1990-01-01',
        residential_address_line1:'12 First Road',residential_city:'Colombo',correspondence_same_as_residential:'same',
        bank_name:'Test Bank',bank_branch:'Central',account_holder_name:'Test Applicant',dividend_bank_account:'0012345679',
        employment_status:'student',source_of_funds:'Savings',tax_residency_outside_sl:'no',pep_declaration:'no'
      };
      state.payload=Object.fromEntries(Object.entries(confirmedFixture).map(([key,value])=>[key,{value, original:value, source:'Synthetic test', confirmed:true}]));
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.reload();
      await button('Continue your application').click();
      await page.getByRole('heading',{name:'Your application draft is prepared'}).waitFor();
      await page.getByText(/required draft answers confirmed and saved/).waitFor();
      console.log('complete preview rendered from saved fixture with reduced motion');
      await button('Close').click();
      await composer.fill('Fill my application');
      await composer.press('Enter');
      await page.getByRole('heading',{name:'CDS application',exact:true}).waitFor();
      await page.getByText(/English application/).waitFor();
      await page.getByText(/Next detail/).waitFor();
      await composer.fill('Change my name to Saman');
      await composer.press('Enter');
      await page.getByText('Proposed · Saman').waitFor();
      if(state.payload.full_legal_name.value!=='Test Applicant')throw Error('Changed without confirmation');
      await button('Cancel').click();
      await composer.fill('Change my name to Saman Perera');
      await composer.press('Enter');
      await page.getByText('Proposed · Saman Perera').waitFor();
      await composer.fill('CONFIRM');
      await composer.press('Enter');
      await page.getByRole('status').filter({hasText:'Saved'}).first().waitFor();
      if(state.payload.full_legal_name.value!=='Saman Perera')throw Error('Confirmed name not persisted');
      await composer.fill('Clear all details on the application');
      await composer.press('Enter');
      const scope=page.getByLabel('Information to manage');
      await scope.waitFor();
      if(await scope.inputValue()!=='draft')throw Error('Incorrect scope');
      if(!state.payload.full_legal_name)throw Error('Cleared before consent');
      console.log('English form, name confirmation, and draft deletion warning passed');
    } catch (e) {
      console.log((await page.locator('body').innerText()).slice(-1200));
      throw e;
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
