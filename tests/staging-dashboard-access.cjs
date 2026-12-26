const assert = require('node:assert/strict');
const { createClient } = require('@supabase/supabase-js');
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { createHmac } = require('node:crypto');
const directory = '../cds-onboarding-agent-admin-dashbord';
const stage = require('dotenv').parse(readFileSync(directory+'/.env.staging'));
const url = stage.STAGING_SUPABASE_URL;
assert.equal(new URL(url).hostname, 'ydxkmdmeaxamxndzgfhr.supabase.co');
const base = 'http://127.0.0.1:3467/api';
const create = () => createClient(url,stage.STAGING_SUPABASE_PUBLISHABLE_KEY,{
  auth:{persistSession:false,autoRefreshToken:false}
});
async function login(role){
  const db=create();
  const result=await db.auth.signInWithPassword({
    email:stage['STAGING_'+role+'_EMAIL'],password:stage['STAGING_'+role+'_PASSWORD']
  });
  assert.ok(!result.error,'Sign in failed for '+role);
  return db;
}
function code(secret){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits=Array.from(secret.toUpperCase().replace(/=+$/,''),c=>alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key=Buffer.from(bits.match(/.{8}/g).map(s=>parseInt(s,2)));
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const digest=createHmac('sha1',key).update(counter).digest();
  return String((digest.readUInt32BE(digest[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
async function get(db,path){
  const session=(await db.auth.getSession()).data.session;
  return fetch(base+path,{headers:{Authorization:'Bearer '+session.access_token}});
}
async function run(){
  const server=spawn(process.execPath,['--import','tsx','server/index.ts'],{
    cwd:directory,env:{...process.env,DASHBOARD_ENV:'staging',NODE_ENV:'production',ENABLE_STAFF_WRITES:'false',PORT:'3467'},
    stdio:'ignore',windowsHide:true
  });
  try{
    let config;
    for(let i=0;i<30&&!config;i++){
      await new Promise(resolve=>setTimeout(resolve,500));
      config=await fetch(base+'/config').then(r=>r.json()).catch(()=>null);
    }
    assert.equal(config?.environment,'staging');
    assert.equal(config.url,url);
    assert.equal(config.writes,false);
    const anon=create();
    assert.equal((await anon.from('onboarding_applications').select('id').limit(1)).error?.code,'42501');
    assert.equal((await anon.rpc('broker_has_permission',{permission_name:'broker.applications'})).error?.code,'42501');
    const customer=await login('CUSTOMER');
    assert.equal((await get(customer,'/applications')).status,403);
    const other=await login('OTHER');
    const files=await customer.from('senfin_documents').select('id,original_filename,storage_path,storage_bucket').like('original_filename','TEST-26-%');
    assert.ok(!files.error);
    const latest=files.data.find(f=>f.original_filename.startsWith('TEST-26-bank-'));
    assert.ok(latest);
    const hidden=await other.from('senfin_documents').select('id').eq('id',latest.id);
    assert.ok(!hidden.error && !hidden.data.length);
    const denied=await other.storage.from(latest.storage_bucket).createSignedUrl(latest.storage_path,30);
    assert.ok(denied.error);
    const own=await customer.storage.from(latest.storage_bucket).createSignedUrl(latest.storage_path,30);
    assert.ok(!own.error);
    const response=await fetch(own.data.signedUrl);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/png');
    console.log('Verified owner access and cross-account isolation for the uploaded bank scan');
    const admin=await customer.from('admin_profiles').select('*').limit(1);
    console.log('Admin table access',admin.status,admin.error?.code);
    assert.ok(['42501','PGRST205'].includes(admin.error?.code));
    const staff=await login('STAFF');
    const factors=await staff.auth.mfa.listFactors();
    const factor=factors.data.totp.find(f=>f.status==='verified');
    assert.ok(factor && stage.STAGING_TOTP_SECRET);
    const verified=await staff.auth.mfa.challengeAndVerify({factorId:factor.id,code:code(stage.STAGING_TOTP_SECRET)});
    assert.ok(!verified.error,'Staff verification failed');
    const queue=await get(staff,'/applications');
    assert.equal(queue.status,200);
    const records=await queue.json();
    assert.ok(records.length>0);
    assert.ok(!records.some(a=>a.id.endsWith('000000000003')));
    const fixture=records.find(a=>a.id==='52000000-0000-4000-8000-000000000001');
    assert.ok(fixture?.assigned && fixture.documents.length);
    const path='/applications/'+fixture.id+'/documents/53000000-0000-4000-8000-000000000001';
    const signed=await get(staff,path);
    assert.equal(signed.status,200);
    const file=await fetch((await signed.json()).url);
    assert.equal(await file.text(),'Synthetic staging document');
    assert.equal((await get(customer,path)).status,403);
    console.log('Verified anonymous denial, customer restrictions, MFA staff queue and private fixture read');
  }finally{server.kill()}
}
run().catch(e=>{console.error(e.name,e.code,e.stack?.split('\n').find(s=>s.includes('staging-dashboard-access.cjs')));process.exitCode=1});
