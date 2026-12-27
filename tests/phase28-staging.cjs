const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createServerClient}=require('@supabase/ssr');
const env=require('dotenv').parse(fs.readFileSync(process.env.SENFIN_STAGING_FILE||'../cds-onboarding-agent-admin-dashbord/.env.staging'));
const url=env.STAGING_SUPABASE_URL,key=env.STAGING_SUPABASE_PUBLISHABLE_KEY;
if(url.replace(/\/$/,'')!=='https://ydxkmdmeaxamxndzgfhr.supabase.co')throw Error('Staging only');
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
const networkFetch=global.fetch;
global.fetch=(input,init)=>{
 const target=new URL(typeof input==='string' ? input : input.url || input.href);
 if(target.pathname.endsWith('/rpc/senfin_customer_submit') || ![origin,new URL(url).origin].includes(target.origin))
   throw Error('Unexpected staging network target');
 return networkFetch(input,init);
};
const handler=(await import('../server.ts')).default;
{
 const vite=await import('vite');await vite.build({logLevel:'error',build:{outDir:'.vercel/phase28'}});
}
app.get('/ocr/:asset',handler);
app.use('/api',(req,res,next)=>{req.url=req.originalUrl;handler(req,res)});
app.use(require('express').static('.vercel/phase28'));
const server=app.listen(3447,'127.0.0.1');
try{
const customer=await login('CUSTOMER'),other=await login('OTHER');
for(const c of [customer,other]){
 const s=await c.state(); console.log(c===customer?'Customer':'Other',{application:!!s.applicationId,editable:s.editable,revision:s.revision,keys:Object.keys(s.payload).length});
}
const initial=await customer.state();
assert.ok(initial.editable && initial.applicationId);
assert.ok(initial.payload.full_legal_name?.value==='Test Applicant' && initial.payload.nic_number?.value==='199000100001','Synthetic staging fixture required');
const application=initial.applicationId, owner=customer.id;
const reviewPath='/api/intake/review?application='+application;
const review=await customer.request(reviewPath);
assert.equal(review.status,200);
console.log('review',review.data.status,review.data.files.length,'files',review.data.issues.length,'issues');
assert.ok(review.data.files.length>=4 && review.data.files.every(f=>f.original_filename.startsWith('TEST-26-')));
for(const path of [reviewPath,'/api/intake/inbox?application='+application,'/api/applications/'+application+'/corrections']){
 const mine=await customer.request(path),theirs=await other.request(path);
 console.log(path.split('?')[0].split('/').pop(),mine.status,theirs.status,mine.data.schemaStatus);
 assert.equal(mine.status,200);assert.ok([403,404].includes(theirs.status));
}
for (const endpoint of ['extracted-fields','field-conflicts','questionnaire','validation','final-review','messages']) {
 const denied=await other.request('/api/applications/'+application+'/'+endpoint);
 assert.equal(denied.status,403,endpoint);
}
console.log('cross-user applicant route checks passed');
const cross=await other.db.from('senfin_applicant_drafts').select('revision').eq('user_id',owner);
assert.ifError(cross.error);assert.deepEqual(cross.data,[]);
const body={owner,applicationId:application,revision:initial.revision,payload:initial.payload};
assert.equal((await other.request('/api/intake','PUT',{...body,payload:{}})).status,403);
assert.equal((await customer.request('/api/intake','PUT',{...body,revision:initial.revision-1})).status,409);
const post={application,revision:review.data.revision,draftRevision:initial.revision,documents:review.data.files.map(f=>f.id)};
assert.equal((await customer.request('/api/intake/review','POST',post)).status,400);
assert.ok(review.data.issues.length>0 && !initial.ready,'Incomplete staging fixture required');
// Do not commit a submission even if a validation rule changes.
assert.equal((await customer.request('/api/intake/review','POST',{...post,consent:'senfin-review-v1'})).status,422);
console.log('isolation, stale revision, consent and incomplete submission checks passed');
if(!process.env.SKIP_PREVIEWS){
for(const file of review.data.files){
 const preview=await customer.request('/api/documents/'+file.id+'/preview');
 assert.equal(preview.status,200);
 assert.equal(new URL(preview.data.url).origin,new URL(url).origin);
 const bytes=await fetch(preview.data.url);
 const original=Buffer.from(await bytes.arrayBuffer());
 assert.ok(bytes.ok && original.length>0);
 if(process.env.REPLACE_TEST_COPY==='1' && file.document_type==='broker_requested'){
   assert.ok(/^TEST-26-letter-.*\.png$/.test(file.original_filename));
   const permit=await customer.request('/api/documents/upload-intent','POST',{
     applicationId:application,documentType:file.document_type,originalFilename:file.original_filename,
     mimeType:'image/png',byteSize:original.length,replacesDocumentId:file.id
   });
   assert.equal(permit.status,201);
   const {signedUploadUrl,intentId,documentId,ticket}=permit.data.intent;
   assert.equal(new URL(signedUploadUrl).origin,new URL(url).origin);
   const upload=await fetch(signedUploadUrl,{method:'PUT',headers:{'Content-Type':'image/png'},body:original});
   assert.ok(upload.ok);
   const done=await customer.request('/api/documents/complete-upload','POST',{intentId,documentId,ticket});
   assert.ok(done.status<300);
   const saved=await customer.request('/api/documents/'+documentId+'/preview');
   assert.equal(saved.status,200);assert.equal(new URL(saved.data.url).origin,new URL(url).origin);
   assert.ok(Buffer.from(await (await fetch(saved.data.url)).arrayBuffer()).equals(original));
   console.log('replacement and byte comparison passed');
 }
}
console.log('private file readback passed');
}
if(process.env.PHASE28_CHECK!=='edit')return;
const {chromium}=require('playwright');
const browser=await chromium.launch({channel:'msedge'});
let expected=initial;
const same=require('node:util').isDeepStrictEqual;
try{
 const context=await browser.newContext();
 await context.addCookies([...customer.cookies].map(([name,value])=>({url:origin,name,value:encodeURIComponent(value),httpOnly:true})));
 const page=await context.newPage();
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const loaded=page.waitForResponse(r=>r.url()===origin+'/api/intake'&&r.status()===200);
 await page.goto(origin);await loaded;
 const button=name=>page.getByRole('button',{name,exact:true}).first();
 const city=initial.payload.residential_city?.value==='Colombo'?'Negombo':'Colombo';
 const text='Change my city to '+city;
 const editor=page.locator('textarea:visible').last();
 await editor.fill(text);await editor.press('Enter');
 const confirm=button('Confirm and save');await confirm.waitFor();
 const patch=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url()===origin+'/api/intake');
 await confirm.click();assert.equal((await patch).status(),200);
 expected=await customer.state();
 assert.equal(expected.revision,initial.revision+1);
 assert.ok(expected.payload.residential_city?.value===city);
 const second=await login('CUSTOMER');
 assert.ok(same((await second.state()).payload,expected.payload));
 await page.reload();await button('Continue your application').click();
 await page.getByRole('region').first().waitFor();
 console.log('browser edit, refresh and second session passed');
 const sql=fs.readFileSync('supabase/inspection/submission_contacts_staging_test.sql','utf8');
 const raw=JSON.parse(sql.match(/supplied:='([^']+)'/)[1]);
 const aliases={full_name:'full_legal_name',account_number:'dividend_bank_account',investment_profile:'investment_objective',is_pep:'pep_declaration'};
 const payload=Object.fromEntries(Object.entries(raw).filter(([k])=>k!=='selected_broker').map(([k,value])=>[aliases[k]||k,{value,original:value,confirmed:true,source:'Synthetic test'}]));
 const result=await customer.request('/api/intake','PUT',{...body,revision:expected.revision,payload});
 assert.equal(result.status,200);expected=result.data;
 assert.ok(same((await second.state()).payload,payload));
 const ready=await customer.request(reviewPath);
 
 console.log('completed draft',expected.ready,expected.pending.length,'issues',ready.data.issues?.length);
 assert.equal(ready.status,200);assert.equal(ready.data.issues.length,0);
 await page.reload();
 await button('Review before submitting').click();
 const consent=page.getByRole('checkbox',{name:/I confirm that the information/});
 await consent.waitFor();assert.equal(await consent.isChecked(),false);
 await consent.check();assert.equal(await button('Submit').isEnabled(),true);
 console.log('review and explicit consent passed without committing a submission');
}finally{
 await browser.close();
 const latest=await customer.state();
 if(latest.revision!==initial.revision){
   assert.ok(latest.revision===expected.revision && same(latest.payload,expected.payload),'Concurrent change, refusing to overwrite');
   const restored=await customer.request('/api/intake','PUT',{...body,revision:latest.revision});
   assert.equal(restored.status,200);assert.ok(same((await customer.state()).payload,initial.payload));
   console.log('original fixture restored',restored.data.revision);
 }
}
}finally{server.closeAllConnections();server.close()}
})().then(()=>process.exit(0)).catch(e=>{console.log('Check failed',e.name,e.message.split('\n')[0].split('https:')[0].slice(0,110),e.status??'',e.stack?.split('\n').filter(l=>l.includes('phase28')).map(l=>l.split('phase28').pop()));process.exit(1)})