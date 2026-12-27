// Offline browser regression. The production field names are used with fictional values.
// Serve only local dashboard build assets and synthetic responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const fields = ["account_currency","account_holder_name","account_number","account_type","applicant_category","bank_branch","bank_code","bank_mailing_address","bank_name","branch_code","communication_method","connected_business_activities","correspondence_address_line1","correspondence_city","correspondence_same_as_residential","date_of_birth","designation","dual_citizenship","email_address","employer_name","employment_status","existing_cds","expected_annual_investment","fatca_crs_obligations","fatca_us_person","first_name","full_name","gender","initials","investment_horizon","investment_profile","investment_purpose","investment_strategy","is_pep","litigation_disclosure","matches_nic_address","middle_names","name_with_initials","names_denoted_by_initials","nationality","nic_issue_date","nic_number","occupation","personal_account","premises_status","residency","residential_address_line1","residential_city","selected_broker","source_of_funds","surname","tax_residency_outside_sl","tin_available","tin_number","title"];
const supplementKeys=['email_address','correspondence_address_line1','correspondence_city'];
const values=Object.fromEntries(fields.map((key,i)=>[key,'Sample '+(i+1)]));
Object.assign(values,{email_address:'applicant@example.invalid',communication_method:'Email',
  correspondence_address_line1:'12 Test Road',correspondence_city:'Colombo',account_number:'001234567812'});
const answers=Object.fromEntries(Object.entries(values).filter(([k])=>!supplementKeys.includes(k)));
const supplement=Object.fromEntries(supplementKeys.map(k=>[k,values[k]]));
const origin='http://localhost:3000';
const directory=path.resolve('../cds-onboarding-agent-admin-dashbord/dist');
const user={id:'10000000-0000-4000-8000-000000000001',email:'staff@example.invalid',role:'authenticated',app_metadata:{},user_metadata:{}};
const token=payload=>Buffer.from(JSON.stringify(payload)).toString('base64url');
const expiry=Math.floor(Date.now()/1000)+3600;
const session={user,access_token:token({alg:'HS256'})+'.'+token({sub:user.id,aal:'aal2',exp:expiry,role:'authenticated'})+'.fixture',
  expires_at:expiry,expires_in:3600,refresh_token:'fixture',token_type:'bearer'};
const application={id:'20000000-0000-4000-8000-000000000001',reference:'SF-TEST0001',name:'Test Applicant',
  status:'approved',risk:'Low',assigned:true,consent:true,revision:1,reviewer:'Test reviewer',
  submittedAt:new Date().toISOString(),updatedAt:new Date().toISOString(),documents:[],evidence:[],answerKeys:Object.keys(answers)};
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    for(const width of [1440]){
      const page=await browser.newPage({viewport:{width,height:960}});
      page.setDefaultTimeout(12000);
      await page.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin==='https://fixture.supabase.co'){
          if(url.pathname==='/auth/v1/token')return route.fulfill({json:session});
          if(url.pathname==='/auth/v1/user')return route.fulfill({json:user});
          return route.abort();
        }
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/api/config')return route.fulfill({json:{configured:true,environment:'staging',
          url:'https://fixture.supabase.co',key:'sb_publishable_fixture',writes:false,reviewResolution:true}});
        if(url.pathname==='/api/applications')return route.fulfill({json:[application]});
        if(url.pathname.endsWith('/answers'))return route.fulfill({json:{answers,supplement,revision:1}});
        if(url.pathname.startsWith('/api/'))return route.fulfill({json:[]});
        const file=path.resolve(directory,'.'+(url.pathname==='/'?'/index.html':url.pathname));
        if(!file.startsWith(directory+path.sep)||!fs.existsSync(file))return route.abort();
        return route.fulfill({path:file});
      });
      await page.routeWebSocket(/.*/,()=>{});await page.goto(origin);
      await page.getByLabel('Email',{exact:true}).fill(user.email);
      await page.getByLabel('Password',{exact:true}).fill('synthetic-only');
      await page.getByRole('button',{name:'Continue',exact:true}).click();
      await page.getByRole('button',{name:'Open '+application.reference}).click();
      await page.getByRole('button',{name:'View submitted answers'}).click();
      await page.getByText('Contact details recovered after approval').waitFor();
      await require('./shared.cjs')(page).snap('staff-answers');
      const rows=await page.locator('.drawer-content .evidence-list > div').evaluateAll(items=>items.map(item=>({
        key:item.querySelector('strong').textContent.replaceAll(' ','_'),value:item.querySelector('b').textContent,
        fits:item.scrollWidth<=item.clientWidth+1
      })));
      assert.equal(rows.length,55);
      assert.equal(new Set(rows.map(r=>r.key)).size,55);
      for(const row of rows)assert.equal(row.value,values[row.key],row.key);
      assert.equal(await page.getByText(/Mobile number missing/).count(),1);
      console.log(width,'px',rows.length,'of 55 values matched, overflow:',rows.filter(r=>!r.fits).map(r=>r.key));
      await page.getByRole('button',{name:'Hide answers'}).click();
      assert.equal(await page.getByText(values.email_address,{exact:true}).count(),0);
      await page.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1});
