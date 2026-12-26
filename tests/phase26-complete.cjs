const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createServerClient}=require('@supabase/ssr');
const env=require('dotenv').parse(fs.readFileSync(process.env.SENFIN_STAGING_FILE||'../cds-onboarding-agent-admin-dashbord/.env.staging'));
const url=env.STAGING_SUPABASE_URL,key=env.STAGING_SUPABASE_PUBLISHABLE_KEY;
if(new URL(url).hostname!=='ydxkmdmeaxamxndzgfhr.supabase.co')throw Error('Staging only');
const origin='http://127.0.0.1:3466';
Object.assign(process.env,{VERCEL:'1',NODE_ENV:'production',APP_URL:origin,NEXT_PUBLIC_APP_URL:origin,PORT:'3447',SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key,ENABLE_DOCUMENT_UPLOADS:'true',ENABLE_LIVE_ONBOARDING:'true',DOCUMENT_JOB_SIGNING_SECRET:crypto.randomBytes(48).toString('hex')});
async function login(who){
 const cookies=new Map();
 const db=createServerClient(url,key,{cookies:{getAll:()=>[...cookies].map(([name,value])=>({name,value})),setAll:list=>list.forEach(c=>cookies.set(c.name,c.value))}});
 const {error,data}=await db.auth.signInWithPassword({email:env['STAGING_'+who+'_EMAIL'],password:env['STAGING_'+who+'_PASSWORD']});
 if(error)throw Error('staging sign-in '+error.status);
 async function request(path,method='GET',body,accept='application/json'){
 const r=await fetch(origin+path,{method,headers:{Accept:accept,origin,'Content-Type':'application/json',Cookie:[...cookies].map(([n,v])=>n+'='+encodeURIComponent(v)).join('; ')},body:body?JSON.stringify(body):undefined});
 const result=await r.text();return {status:r.status,data:result.startsWith('{')?JSON.parse(result):result};
 }
 const state=async()=>{const r=await request('/api/intake');assert.equal(r.status,200);return r.data};
 return {db,cookies,request,state,id:data.user.id};
}
(async()=>{
const app=require('express')();
const groq=require('dotenv').parse(fs.readFileSync('.env'));
for(const k of ['GROQ_API_KEY','GROQ_MODEL','GROQ_EXTRACTION_MODEL'])if(groq[k])process.env[k]=groq[k];
process.env.DOCUMENT_EXTERNAL_AI_ENABLED='true';
process.env.DOCUMENT_EXTERNAL_AI_APPROVED='true';
process.env.GROQ_VISION_APPROVED='false';
const handler=(await import('../server.ts')).default;
if(!fs.existsSync('.vercel/phase26/index.html')||process.env.REBUILD_STAGING==='1'){
 const vite=await import('vite');await vite.build({logLevel:'error',build:{outDir:'.vercel/phase26'}});
}
app.get('/ocr/:asset',handler);
app.use('/api',(req,res,next)=>{req.url=req.originalUrl;handler(req,res)});
app.use(require('express').static('.vercel/phase26'));
const server=app.listen(3466,'127.0.0.1');
try{
const customer=await login('CUSTOMER'),other=await login('OTHER');
for(const c of [customer,other]){
 const s=await c.state(); console.log(c===customer?'Customer':'Other',{application:!!s.applicationId,editable:s.editable,revision:s.revision,keys:Object.keys(s.payload).length});
}
const initial=await customer.state();
const docs=async()=>{const r=await customer.request('/api/applications/'+initial.applicationId+'/documents');assert.equal(r.status,200);return r.data.documents.filter(d=>d.isActive)};
const active=await docs();
console.log('Slots',active.map(d=>d.documentType));
assert.ok(active.every(d=>/^TEST-(251|26)-/.test(d.originalFilename)));
assert.ok(active.length>=4);
assert.ok(['QA Labs','QA Studio'].includes(initial.payload.employer_name?.value));
assert.equal(initial.payload.full_legal_name?.value,'Test Applicant');
const {chromium}=require('playwright');
const browser=await chromium.launch({channel:'chrome'});
let page;
async function open(user){
 const context=await browser.newContext();
 await context.addCookies([...user.cookies].map(([name,value])=>({url:origin,name,value:encodeURIComponent(value),httpOnly:true})));
 const p=await context.newPage();
 p.setDefaultTimeout(90000);
 p.on('response',r=>{const path=new URL(r.url()).pathname;if(path.startsWith('/api/intake')||path.startsWith('/api/auth'))console.log(r.request().method(),path,r.status())});
 p.on('pageerror',err=>console.log('page error',err.name,err.message.slice(0,90)));
 const loaded=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/intake'&&r.status()===200);
 await p.goto(origin);await loaded;await p.waitForTimeout(500);return p;
}
try{
page=await open(customer);
const button=name=>page.getByRole('button',{name,exact:true}).first();
const chat=async(text)=>{const editor=page.locator('textarea:visible').last();await editor.fill(text);await editor.press('Enter')};
const edit=async(text)=>{
 const saved=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/api/intake'),{timeout:90000});
 saved.catch(()=>{});
 await chat(text);await button('Confirm and save').click();assert.equal((await saved).status(),200);
 await page.getByText('Your application has been updated.',{exact:true}).first().waitFor();
};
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
Object.assign(raw,{applicant_category:'resident_individual',title:'Mr',surname:'Applicant',initials:'T',names_denoted_by_initials:'Test',premises_status:'Rented',expected_annual_investment:'50000',investment_strategy:'Buy and hold',connected_business_activities:'None',fatca_us_person:'No',dual_citizenship:'No',litigation_disclosure:'No'});

Object.assign(raw,{residential_address_line1:'55 Test Road, Galle',residential_city:'Galle',bank_name:'TEST BANK',dividend_bank_account:'001234567812',employment_status:'employed',occupation:'Teacher',employer_name:'QA Labs',building_number:'55',bank_mailing_address:'12 First Road, Colombo',employer_address:'22 First Road',name_with_initials:'T. Applicant',first_name:'Test',employment_sector:'Private',designation:'Teacher'});
const {fields}=require('../src/lib/onboarding/intake.ts');
const cacheKey='senfin:application:v1:'+customer.id+':'+initial.applicationId;
const waitForRevision=async rev=>page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision>=rev,{key:cacheKey,rev},{timeout:60000});
await waitForRevision(initial.revision);
if(!initial.ready)await chat('Open my application');
const all=page.getByRole('button',{name:'Review before submitting',exact:true});
const step=page.locator('[data-question]').first();
const save=async action=>{
 const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/api/intake'),{timeout:60000});saved.catch(()=>{});
 await action();
 const response=await saved;
 assert.equal(response.status(),200);
 const rev=JSON.parse((await response.text()).split('data: ')[1]).revision;
 await waitForRevision(rev);return rev;
};
for(let count=0;count<fields.length*2;count++){
 await step.or(all).first().waitFor({timeout:20000});
 if(await all.isVisible())break;
 const k=await step.getAttribute('data-question');
 const wanted=raw[k];
 console.log('adaptive field',k);
 if(!wanted)throw Error('Missing fixture for '+k);
 const btn=name=>step.getByRole('button',{name,exact:true}).first();
 if(await btn('Use alternative').isVisible()&&k==='residential_address_line1'){
   await save(()=>btn('Use alternative').click());continue;
 }
 const reveal=step.getByRole('button',{name:/reveal|show/i}).first();
 if(await reveal.isVisible())await reveal.click();
 const field=step.locator('input,select').first();
 if(await field.isVisible()){
   if(await field.inputValue()!==wanted){
     if(await field.evaluate(n=>n.tagName)==='SELECT')await field.selectOption(wanted);
     else await field.fill(wanted);
   }
 }else{
   const option=fields.find(f=>f.key===k)?.choices.find(c=>c.value===wanted);
   const choice=btn(option?.label||wanted);
   if(await choice.isVisible()&&await choice.getAttribute('aria-pressed')!=='true')await choice.click();
 }
 const confirmation=step.getByRole('button',{name:/^(Keep current|Confirm declaration|Confirm and continue)$/}).first();
 await save(()=>confirmation.click({timeout:5000}));
}
await all.waitFor();
const ready=await customer.state();assert.ok(ready.ready);
console.log('complete',ready.revision);

const original=ready.payload.occupation.value;
const role=original==='Lecturer'?'Teacher':'Lecturer';
const row=page.locator('[data-field=occupation]');
await row.locator('xpath=ancestor::details').evaluate(d=>d.open=true);
await row.getByRole('button',{name:'Edit',exact:true}).click();
await save(()=>row.locator('input').first().fill(role));
await save(()=>row.getByRole('button',{name:'Confirm and continue'}).click());
const direct=await customer.state();
assert.equal(direct.payload.occupation.value,role);
console.log('editable application',direct.revision);
const {ChatGroq}=require('@langchain/groq');
const {z}=require('zod');
const {tool}=require('@langchain/core/tools');
const {loadPreparationProgress}=require('../server/agent/preparation-progress.ts');
const llm=new ChatGroq({model:process.env.GROQ_MODEL,maxRetries:0,temperature:0,timeout:25000});
const state=await loadPreparationProgress(customer.db,customer.id);
assert.equal(state.revision,direct.revision);
const message='Change my occupation to Analyst and my employer is QA Studio';
const target={owner:customer.id,revision:direct.revision,applicationId:direct.applicationId,text:message,context:[]};
const start=Date.now();
let plan,latency;
const prepare=tool(async({revision})=>{
 assert.equal(revision,direct.revision);
 const before=Date.now();
 const result=await customer.request('/api/intake/prepare','POST',target);
 latency=Date.now()-before;
 assert.equal(result.status,200);plan=result.data;
 return JSON.stringify({fields:plan.changes.map(c=>c.key),action:'confirm'});
},{name:'prepare_application_update',description:'Prepare an update for review using the authoritative saved revision.',schema:z.object({revision:z.number().int()})});
const response=await llm.bindTools([prepare],{tool_choice:'required'}).invoke([['system','Current authoritative preparation: '+JSON.stringify(state)+'. Call prepare_application_update with the current revision. Do not claim success.'],['human',message]]);
assert.equal(response.tool_calls?.[0]?.name,prepare.name);
await prepare.invoke(response.tool_calls[0].args);
assert.deepEqual(plan.changes.map(c=>c.value),['Analyst','QA Studio']);
console.log('live prepare tool',latency,'ms; total',Date.now()-start,'ms');
assert.equal((await customer.state()).revision,direct.revision);
await edit(message);
const changed=await customer.state();
assert.equal(changed.payload.occupation.value,'Analyst');
assert.equal(changed.payload.employer_name.value,'QA Studio');
assert.equal(changed.revision,direct.revision+1);
assert.ok(changed.ready);
await page.reload();await all.waitFor();
const mobile=await open(await login('CUSTOMER'));
await mobile.setViewportSize({width:390,height:844});
await mobile.locator('[data-field=occupation]').filter({hasText:'Analyst'}).waitFor({state:'attached'});
console.log('refresh and second session',changed.revision);
const retained=await docs();
await chat('Delete my preparation draft');
await button('Review changes').click();
await page.getByLabel(/Type CONFIRM DELETE MY INFO/).fill('CONFIRM DELETE MY INFO');
const removal=page.waitForResponse(r=>r.url().endsWith('/api/privacy'));removal.catch(()=>{});
await button('Confirm deletion').click();
assert.equal((await removal).status(),200);
await waitForRevision(changed.revision+1);
assert.deepEqual((await customer.state()).payload,{});
assert.deepEqual((await docs()).map(d=>d.id).sort(),retained.map(d=>d.id).sort());
await mobile.reload();
await mobile.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision===rev,{key:cacheKey,rev:changed.revision+1});
assert.equal(await mobile.locator('[data-field=occupation]').filter({hasText:'Analyst'}).count(),0);
console.log('authorized draft deletion, metadata refresh and document retention verified');
}catch(e){if(page)console.log('buttons',(await page.getByRole('button').allTextContents()).slice(0,22));throw e}finally{await browser.close()}
}finally{server.closeAllConnections();server.close()}
})().then(()=>process.exit(0)).catch(e=>{console.log('Check failed',e.name,e.message.split('\n')[0].split('https:')[0].slice(0,110),e.status??'',e.stack?.split('\n').filter(l=>l.includes('phase26')).map(l=>l.split('phase26').pop()));process.exit(1)})
