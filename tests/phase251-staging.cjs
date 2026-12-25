const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createServerClient}=require('@supabase/ssr');
const env=require('dotenv').parse(fs.readFileSync(process.env.SENFIN_STAGING_FILE||'../cds-onboarding-agent-admin-dashbord/.env.staging'));
const url=env.STAGING_SUPABASE_URL,key=env.STAGING_SUPABASE_PUBLISHABLE_KEY;
if(new URL(url).hostname!=='ydxkmdmeaxamxndzgfhr.supabase.co')throw Error('Staging only');
const origin='http://127.0.0.1:3447';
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
process.env.DOCUMENT_EXTERNAL_AI_ENABLED='false';
const handler=(await import('../server.ts')).default;
if(!fs.existsSync('.vercel/phase251/index.html')||process.env.REBUILD_STAGING==='1'){
 const vite=await import('vite');await vite.build({logLevel:'error',build:{outDir:'.vercel/phase251'}});
}
app.get('/ocr/:asset',handler);
app.use('/api',(req,res,next)=>{req.url=req.originalUrl;handler(req,res)});
app.use(require('express').static('.vercel/phase251'));
const server=app.listen(3447,'127.0.0.1');
try{
const customer=await login('CUSTOMER'),other=await login('OTHER');
for(const c of [customer,other]){
 const s=await c.state(); console.log(c===customer?'Customer':'Other',{application:!!s.applicationId,editable:s.editable,revision:s.revision,keys:Object.keys(s.payload).length});
}
const initial=await customer.state();
if(Object.keys(initial.payload).length){
 assert.equal(initial.payload.full_legal_name?.source,'Synthetic staging fixture','Requires an empty draft or the completed test fixture');
 assert.equal((await customer.request('/api/intake','PUT',{owner:customer.id,applicationId:initial.applicationId,revision:initial.revision,payload:{}})).status,200);
}
if(process.env.SKIP_DOCUMENTS!=='1'){
const sharp=require('sharp');

const {chromium}=require('playwright');
const browser=await chromium.launch({channel:'chrome'});
try{
const page=await browser.newPage();
page.on('pageerror',e=>console.log(e.message.slice(0,120)));const bundle=await require('esbuild').build({entryPoints:['src/lib/documents/scan.ts'],bundle:true,platform:'browser',format:'iife',globalName:'scanner',external:['pdfjs-dist'],write:false});
await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/ocr/'))return r.fulfill({path:'dist'+u.pathname});return r.fulfill({contentType:'text/html',body:'<title>Synthetic scanner</title>'})});
await page.goto(origin);await page.addScriptTag({content:bundle.outputFiles[0].text});
const s=await customer.state();
async function upload(type,lines){
 const name='TEST-251-'+type+'.png';
 const list=await customer.request('/api/applications/'+s.applicationId+'/documents');assert.equal(list.status,200);
 const current=list.data.documents.find(d=>d.documentType===type&&d.isActive);
 if(current&&current.originalFilename!==name)throw Error('Refusing to replace unrelated fixture');
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="960"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" font-size="52">'+['SYNTHETIC QA ONLY',...lines].map((line,i)=>'<text x="70" y="'+(90+i*100)+'">'+line+'</text>').join('')+'</g></svg>';
 const bytes=await sharp(Buffer.from(svg)).png().toBuffer();
 const permit=await customer.request('/api/documents/upload-intent','POST',{applicationId:s.applicationId,documentType:type,originalFilename:name,mimeType:'image/png',byteSize:bytes.length,replacesDocumentId:current?.id});
 console.log(type,'intent',permit.status,permit.data.code);assert.equal(permit.status,201);
 const {signedUploadUrl,intentId,documentId,ticket}=permit.data.intent;
 assert.equal(new URL(signedUploadUrl).origin,new URL(url).origin);
 const up=await fetch(signedUploadUrl,{method:'PUT',headers:{'Content-Type':'image/png'},body:bytes});assert.ok(up.ok);
 const done=await customer.request('/api/documents/complete-upload','POST',{intentId,documentId,ticket});
 console.log(type,'saved',done.status,done.data.code);assert.ok(done.status<300);
 const preview=await customer.request('/api/documents/'+documentId+'/preview');assert.equal(preview.status,200);
 const file=await fetch(preview.data.url);assert.ok(file.ok);
 const copy=Buffer.from(await file.arrayBuffer());assert.ok(copy.equals(bytes));
 const draft=await page.evaluate(async({data,type})=>{
  const f=new File([Uint8Array.from(atob(data),v=>v.charCodeAt(0))],'TEST.png',{type:'image/png'});
  const fields={};await scanner.scanFile(f,type,AbortSignal.timeout(120000),()=>{},o=>Object.assign(fields,o));
  return fields;
 },{data:copy.toString('base64'),type});
 console.log('OCR',Object.keys(draft));
 for(const item of Object.values(draft))item.source+=' · '+documentId.slice(-6);
 return draft;
}
const bank=await upload('bank_proof',['TEST BANK - SAMPLE STATEMENT','Account Holder: Test Applicant','Account Number: 001234567812','Branch: Central','Address: 12 First Road, Colombo']);
for(const k of ['full_legal_name','account_holder_name','bank_mailing_address','bank_name','dividend_bank_account'])assert.ok(bank[k],k);
const letter=await upload('broker_requested',['EMPLOYMENT LETTER','Full Name: Test Applicant','NIC Number: 199000100001','Occupation: Engineer','Employer: Test Technologies','Office Address: 22 First Road']);
for(const k of ['full_legal_name','nic_number','occupation','employer_name','employer_address'])assert.ok(letter[k],k);
console.log('A and B verified');
const replacement=await upload('broker_requested',['EMPLOYMENT LETTER','Full Name: Test Applicant','NIC Number: 199000100001','Occupation: Teacher','Employer: Test Technologies','Office Address: 22 First Road']);
const {reconcileReplacement}=require('../src/lib/onboarding/draft-edits.ts');
const next=reconcileReplacement({...bank,...letter,occupation:{...letter.occupation,confirmed:true}},replacement,[letter.occupation.source]);
assert.equal(next.occupation.confirmed,false);assert.equal(next.occupation.conflict,'Teacher');assert.deepEqual(next.dividend_bank_account,bank.dividend_bank_account);
console.log('J verified');
}finally{await browser.close()}
}
{
const {chromium}=require('playwright');
const browser=await chromium.launch({channel:'chrome'});
let page;
async function open(user){
 const context=await browser.newContext();
 await context.addCookies([...user.cookies].map(([name,value])=>({url:origin,name,value:encodeURIComponent(value),httpOnly:true})));
 const p=await context.newPage();
 p.setDefaultTimeout(30000);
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
 const saved=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/api/intake'),{timeout:45000});
 saved.catch(()=>{});
 await chat(text);await button('Confirm and save').click();assert.equal((await saved).status(),200);
 await page.getByText('Your application has been updated.',{exact:true}).first().waitFor();
};
const before=await customer.state();
const suffix=String(Date.now()).slice(-5);
const role='Analyst '+suffix;
await edit('Change my occupation to '+role);
const first=await customer.state();assert.equal(first.revision,before.revision+1);assert.equal(first.payload.occupation.value,role);
const cacheKey='senfin:application:v1:'+customer.id+':'+first.applicationId;
const cache=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),cacheKey);
assert.equal((await cache()).revision,first.revision);
assert.ok(await page.getByText(role,{exact:false}).count());
console.log('C verified');
await edit('Change my occupation to Designer '+suffix+' and my employer is ABC Technologies '+suffix);
const second=await customer.state();assert.equal(second.revision,first.revision+1);assert.equal(second.payload.occupation.value,'Designer '+suffix);assert.equal(second.payload.employer_name.value,'ABC Technologies '+suffix);
console.log('D verified');
await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({revision:999999,payload:'stale'})),cacheKey);
await page.reload();await page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision===rev,{key:cacheKey,rev:second.revision});
assert.deepEqual(Object.keys(await cache()).sort(),['revision','stage','syncedAt']);
await chat('What is my occupation?');
await page.locator('input[aria-label="Occupation / role"]').first().waitFor();
assert.equal(await page.locator('input[aria-label="Occupation / role"]').first().inputValue(),'Designer '+suffix);console.log('E and I verified');
const p2=await open(await login('CUSTOMER'));
assert.equal(await p2.evaluate(key=>JSON.parse(localStorage.getItem(key)).revision,cacheKey),second.revision);
await p2.locator('textarea:visible').last().fill('What is my occupation?');await p2.locator('textarea:visible').last().press('Enter');
await p2.locator('input[aria-label="Occupation / role"]').first().waitFor();
assert.equal(await p2.locator('input[aria-label="Occupation / role"]').first().inputValue(),'Designer '+suffix);console.log('F verified');
const field=page.locator('input[aria-label="Occupation / role"]').first();
const savedPut=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/api/intake'));
await field.fill('Lecturer');assert.equal((await savedPut).status(),200);
await page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision===rev,{key:cacheKey,rev:second.revision+1});
await chat('What is my occupation?');await page.waitForTimeout(1600);
assert.equal(await field.inputValue(),'Lecturer');assert.equal((await customer.state()).payload.occupation.value,'Lecturer');console.log('G verified');
const attack=await other.request('/api/intake','PUT',{owner:customer.id,applicationId:second.applicationId,revision:second.revision,payload:{}});
assert.equal(attack.status,403);
const stale=await customer.request('/api/intake','PUT',{owner:customer.id,applicationId:second.applicationId,revision:first.revision,payload:{}});
assert.equal(stale.status,409);
assert.equal((await customer.state()).revision,second.revision+1);
const cross=await other.db.from('senfin_applicant_drafts').select('revision').eq('user_id',customer.id);
assert.ifError(cross.error);assert.deepEqual(cross.data,[]);
console.log('K and stale revision verified');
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
const full=Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,{value,original:value,source:'Synthetic staging fixture',confirmed:true}]));
const target=await customer.state();
const fill=await customer.request('/api/intake','PUT',{owner:customer.id,applicationId:target.applicationId,revision:target.revision,payload:full});
assert.equal(fill.status,200);console.log('complete fixture',fill.data.ready,fill.data.pending);assert.ok(fill.data.ready);
await page.reload();
await button('Review before submitting').waitFor();
await edit('Change my city to Negombo');
const modified=await customer.state();
assert.equal(modified.payload.residential_city.value,'Negombo');assert.equal(modified.ready,true);
await page.getByText('Negombo',{exact:false}).first().waitFor();
console.log('L verified');
await chat('Change my city to Colombo');
await button('Confirm and save').waitFor();
const originalFetch=global.fetch;
let failed=false;
global.fetch=async(input,init)=>{
 if(String(input).startsWith(url+'/rest/v1/senfin_applicant_drafts')&&init?.method==='PATCH'){
   failed=true;return new Response(JSON.stringify({code:'XX000',message:'Synthetic failure'}),{status:500});
 }
 return originalFetch(input,init);
};
try{
 await button('Confirm and save').click();
 await page.getByText('Save failed',{exact:false}).first().waitFor();
 assert.equal(failed,true);assert.equal(await page.getByText('Your application has been updated.',{exact:true}).count(),0);
}finally{global.fetch=originalFetch}
assert.equal((await customer.state()).revision,modified.revision);
console.log('H verified');

}catch(err){console.log('browser check',err.name,err.message.split('\n')[0].slice(0,120));throw err}finally{await browser.close()}
}
}finally{server.closeAllConnections();server.close()}
})().then(()=>process.exit(0)).catch(e=>{console.log('Check failed',e.name,e.message.split('\n')[0].split('https:')[0].slice(0,110),e.status??'',e.stack?.split('\n').filter(l=>l.includes('phase251')).map(l=>l.split('phase251').pop()));process.exit(1)})