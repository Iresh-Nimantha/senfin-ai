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
const fullRun=process.env.FULL_STAGE_OCR==='1';
if(process.env.CHECK_STAGE_REVIEW==='1'){
 assert.equal(initial.payload.full_legal_name?.value,'Test Applicant');
 assert.ok(!initial.ready && active.length===5);
 const preview=await customer.request('/api/intake/review?application='+initial.applicationId);
 assert.equal(preview.status,200);
 const {data}=preview;
 assert.ok(data.issues.length>0);
 assert.equal(data.email,(await customer.db.auth.getUser()).data.user.email);
 const result=await customer.request('/api/intake/review','POST',{
   application:initial.applicationId,revision:data.revision,draftRevision:data.draftRevision,
   documents:data.files.map(f=>f.id),consent:'senfin-review-v1'
 });
 assert.equal(result.status,422);
 assert.deepEqual(result.data.issues,data.issues);
 assert.equal((await customer.state()).revision,initial.revision);
 console.log('Staging preflight verified email and blocked incomplete POST with',data.issues.length,'issues');
 return;
}
if(fullRun){
 assert.ok(initial.editable && Object.keys(initial.payload).length===0);
 assert.equal(active.length,5);
}
const sharp=require('sharp');
async function file(name,lines){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1080"><rect width="1600" height="1080" fill="white"/><g font-family="Arial" font-size="52">'+['SYNTHETIC QA ONLY',...lines].map((line,i)=>'<text x="70" y="'+(90+i*100)+'">'+line+'</text>').join('')+'</g></svg>';
 return {name:'TEST-26-'+name+'.png',mimeType:'image/png',buffer:await sharp(Buffer.from(svg)).png().toBuffer()};
}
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

page.setDefaultTimeout(15000);
page.on('response',async r=>{const path=new URL(r.url()).pathname;if(path.includes('/api/documents/')||path.endsWith('/documents'))console.log(path.split('/').pop(),r.status())});
if(initial.payload.full_legal_name?.source==='Synthetic staging fixture'){
 assert.equal((await customer.request('/api/intake','PUT',{owner:customer.id,applicationId:initial.applicationId,revision:initial.revision,payload:{}})).status,200);
 await page.reload();await page.waitForTimeout(3000);
}
if(!(await customer.state()).payload.occupation){
 await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('senfin:application:')));
 await edit('My occupation is Teacher and my employer is QA Labs');
}
await page.locator('[aria-label="Add documents"]').first().click();
await page.waitForTimeout(5500);
const choose=async(label,name,lines)=>{
 const response=page.waitForResponse(r=>r.url().endsWith('/complete-upload'),{timeout:55000});response.catch(()=>{});
 await page.locator('input[aria-label="'+label+'"]').first().setInputFiles(await file(name,lines));
 assert.ok((await response).ok());
};
if(fullRun){
 const started=Date.now();
 const scans=[];
 page.on('requestfinished',request=>{
   if(request.method()==='POST'&&request.url().endsWith('/intake/analysis')){
     console.log('Semantic analysis elapsed ms',Math.round(request.timing().responseEnd));
   }
 });
 page.on('response',r=>{
   if(r.request().method()==='POST'&&r.url().endsWith('/intake/analysis')){
     scans.push(r.status());
     console.log('Semantic analysis',r.status());
   }
 });
 await choose('NIC (front)','front-'+started,['NIC: 199000100001','Full Name: Test Applicant','Occupation: Teacher']);
 await choose('NIC (back)','back-'+started,['Residential Address: 12 First Road, Negombo','City: Negombo']);
 await page.locator('summary').filter({hasText:'Additional documents'}).click();
 await choose('Broker requested','letter-'+started,['EMPLOYMENT LETTER','Full Name: Test Applicant','Occupation: Teacher','Employer: QA Labs','Office Address: 22 First Road']);
 await choose('Selfie (conditional)','selfie-'+started,['NO BIOMETRIC CONTENT']);
 await choose('Bank statement','bank-'+started,['TEST BANK - SAMPLE STATEMENT','Account Holder: Test Applicant','Account Number: 001234567812','Branch: Central','Address: 12 First Road, Colombo']);
 await page.getByRole('progressbar').first().waitFor({timeout:60000});
 await page.getByRole('progressbar').first().waitFor({state:'hidden',timeout:240000});
 await page.waitForTimeout(3500);
 const saved=await customer.state();
 console.log('Full upload and scan',Date.now()-started,'ms',scans,'revision',saved.revision,Object.keys(saved.payload));
 assert.ok(saved.payload.nic_number&&saved.payload.bank_name&&saved.payload.dividend_bank_account);
 assert.equal(saved.payload.nic_number.value,'199000100001');
 assert.equal(saved.payload.dividend_bank_account.value,'001234567812');
 assert.equal(saved.payload.residential_city.value,'Negombo');
 assert.equal(saved.payload.full_legal_name.value,'Test Applicant');
 assert.ok(scans.length>=4&&scans.every(s=>s===200));
 const current=await docs();
 assert.ok(current.every(d=>!active.some(a=>a.id===d.id)));
 const cacheKey='senfin:application:v1:'+customer.id+':'+initial.applicationId;
 await page.reload();
 await page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision===rev,{key:cacheKey,rev:saved.revision});
 assert.deepEqual((await customer.state()).payload,saved.payload);
 console.log('Verified reload and persistence');
 return;
}
if(!active.some(d=>d.documentType==='nic_front')){
 await choose('NIC (front)','front',['NIC: 199000100001','Full Name: Test Applicant','Occupation: Teacher']);
 await button('Preview TEST-26-front.png').click();
 await button('Zoom in').click();await page.keyboard.press('Escape');console.log('Preview verified');
}
if(!active.some(d=>d.documentType==='nic_back'))await choose('NIC (back)','back',['Residential Address: 12 First Road, Negombo','City: Negombo']);
if(!active.some(d=>d.documentType==='selfie'))await choose('Selfie (conditional)','selfie',['NO BIOMETRIC CONTENT']);
if(!initial.payload.nic_number){await page.waitForTimeout(2500);
console.log('document UI',(await page.locator('[role=dialog]').allTextContents()).join(' ').slice(0,270));
await page.getByRole('progressbar').first().waitFor({timeout:45000});
await page.getByRole('progressbar').first().waitFor({state:'hidden',timeout:200000});
await page.waitForTimeout(4000);
const scanned=await customer.state();
console.log('scanned',scanned.revision,Object.keys(scanned.payload));
assert.ok(scanned.payload.nic_number&&scanned.payload.bank_name);
}

const before=await customer.state();
const previous=(await docs()).find(d=>d.documentType==='nic_back');
assert.ok(previous);
const fileInput=page.locator('input[aria-label="NIC (back)"]').first();
const name='back-check-'+Date.now();
const lines=['Residential Address: 55 Test Road, Galle','City: Galle'];
await page.route('**/api/documents/upload-intent',route=>route.fulfill({status:503,json:{error:'Synthetic intent failure'}}),{times:1});
await fileInput.setInputFiles(await file(name,lines));
await page.getByText('Synthetic intent failure',{exact:false}).first().waitFor();
assert.equal((await docs()).find(d=>d.documentType==='nic_back').id,previous.id);
assert.equal((await customer.state()).revision,before.revision);
console.log('failed replacement preserved active document and revision');
const analysis=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/intake/analysis'),{timeout:120000});analysis.catch(()=>{});
const upload=page.waitForResponse(r=>r.url().endsWith('/complete-upload'),{timeout:60000});upload.catch(()=>{});
await button('Retry TEST-26-'+name+'.png').click();
assert.ok((await upload).ok());
await page.getByRole('progressbar').first().waitFor({timeout:40000});
await button('Cancel scan').click();
await button('Submit & Analyze').waitFor({timeout:30000});
await button('Submit & Analyze').click();
console.log('interrupted, restarted');
const result=await analysis;
console.log('Groq',result.status(),Object.keys((await result.json()).suggestions??{}));
assert.ok(result.ok());
await page.getByRole('progressbar').first().waitFor({state:'hidden',timeout:120000});
const latest=(await docs()).find(d=>d.documentType==='nic_back');
assert.notEqual(previous.id,latest.id);
const saved=await customer.state();
console.log('replacement',saved.revision,saved.payload.residential_city?.conflict,!!saved.payload.residential_city?.confirmed);
assert.equal(saved.payload.residential_city.conflict,'Galle');
assert.ok(!saved.payload.residential_city.confirmed);
assert.deepEqual(before.payload.occupation,saved.payload.occupation);
assert.deepEqual(before.payload.dividend_bank_account,saved.payload.dividend_bank_account);
const cacheKey='senfin:application:v1:'+customer.id+':'+initial.applicationId;
await page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision===rev,{key:cacheKey,rev:saved.revision});
console.log('replacement verified');
console.log('buttons',(await page.getByRole('button').allTextContents()).filter(s=>s.includes('Confirm')).slice(0,8));

const city=page.locator('[data-field=residential_city]');
await city.getByRole('button',{name:'Review and confirm'}).click();
await city.getByRole('button',{name:'Use alternative'}).click();
const waitForRevision=async rev=>page.waitForFunction(({key,rev})=>JSON.parse(localStorage.getItem(key)||'{}').revision>=rev,{key:cacheKey,rev},{timeout:45000});
await waitForRevision(saved.revision+1);
await city.getByRole('button',{name:'Confirm and continue'}).click();
await waitForRevision(saved.revision+2);
const accepted=await customer.state();
assert.equal(accepted.payload.residential_city.value,'Galle');
assert.equal(accepted.payload.residential_city.confirmed,true);
console.log('UI review confirmed',accepted.revision);

}catch(e){
 if(page)console.log('UI', (await page.locator('[role=dialog]').allTextContents()).join(' ').slice(0,450), (await page.getByRole('button').allTextContents()).slice(-13));
 throw e;
}finally{await browser.close()}
}finally{server.closeAllConnections();server.close()}
})().then(()=>process.exit(0)).catch(e=>{console.log('Check failed',e.name,e.message.split('\n')[0].split('https:')[0].slice(0,110),e.status??'',e.stack?.split('\n').filter(l=>l.includes('phase26')).map(l=>l.split('phase26').pop()));process.exit(1)})
