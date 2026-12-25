// Opt-in synthetic benchmark. No production Supabase connection, document files or user input.
const fs=require('node:fs');
const config=require('dotenv').parse(fs.readFileSync('.env'));
for(const key of ['GROQ_MODEL','GROQ_API_KEY','GROQ_EXTRACTION_MODEL'])if(config[key])process.env[key]=config[key];
process.env.DOCUMENT_EXTERNAL_AI_ENABLED='true';
process.env.DOCUMENT_EXTERNAL_AI_APPROVED='true';
process.env.GROQ_VISION_APPROVED='false';
const {ChatGroq}=require('@langchain/groq');
const {tool}=require('@langchain/core/tools');
const {z}=require('zod');
const {prepareApplicationUpdate}=require('../src/lib/onboarding/application-tools.ts');
const {groundedSuggestions}=require('../src/lib/documents/scan.ts');
const {extractStructuredFieldsFromText}=require('../server/extraction/structured-text-extractor.ts');
const model=process.env.GROQ_MODEL;
const fixtures=[
 ['English','My occupation is Teacher and my employer is QA Labs',{occupation:'Teacher',employer_name:'QA Labs'}],
 ['Sinhala','මගේ රැකියාව Teacher',{occupation:'Teacher'}],
 ['Tamil','என் தொழில் Engineer',{occupation:'Engineer'}],
 ['Romanized','mage rakiyawa Designer',{occupation:'Designer'}],
 ['Mixed','මගේ රැකියාව Analyst and my employer is QA Labs',{occupation:'Analyst',employer_name:'QA Labs'}],
];
const docs=[
 ['nic_front','SYNTHETIC NIC\nFull Name: Test Applicant\nNIC: 199000100001\nOccupation: Teacher',{full_legal_name:'Test Applicant',nic_number:'199000100001',occupation:'Teacher'}],
 ['nic_back','SYNTHETIC NIC\nResidential Address: 55 Test Road, Galle\nCity: Galle',{residential_address_line1:'55 Test Road, Galle',residential_city:'Galle'}],
 ['tin_evidence','SYNTHETIC TIN CERTIFICATE\nTaxpayer Name: Test Applicant\nTIN: 123456789\nRegistered Address: 22 Example Road, Colombo',{taxpayer_name:'Test Applicant',tin_number:'123456789',registered_address:'22 Example Road, Colombo'}],
 ['address_proof','SYNTHETIC ADDRESS PROOF\nFull Name: Test Applicant\nResidential Address: 22 Example Road, Colombo\nCity: Colombo',{full_legal_name:'Test Applicant',residential_address_line1:'22 Example Road, Colombo',residential_city:'Colombo'}],
 ['company_registration','SYNTHETIC COMPANY CERTIFICATE\nCompany Name: QA Studio\nRegistered Address: 12 First Road, Colombo',{company_name:'QA Studio',registered_address:'12 First Road, Colombo'}],
 ['passport_bio','SYNTHETIC PASSPORT\nPassport Number: N1234567\nDate of Birth: 1990-01-01\nSurname: Applicant',{passport_number:'N1234567',date_of_birth:'1990-01-01',surname:'Applicant'}],
 ['bank_proof','SYNTHETIC TEST\nBank Name: QA Bank\nAccount Holder: Test Applicant\nAccount Number: 001234567812\nAddress: 12 First Road, Colombo',{bank_name:'QA Bank',account_holder_name:'Test Applicant',dividend_bank_account:'001234567812',bank_mailing_address:'12 First Road, Colombo'}],
 ['broker_requested','SYNTHETIC EMPLOYMENT LETTER\nFull Name: Test Applicant\nNIC Number: 199000100001\nOccupation: Engineer\nEmployer: QA Labs\nOffice Address: 22 Test Road',{full_legal_name:'Test Applicant',nic_number:'199000100001',occupation:'Engineer',employer_name:'QA Labs',employer_address:'22 Test Road'}]
];
function score(data,expected){return {correct:Object.entries(expected).filter(([k,v])=>data[k]===v).length,total:Object.keys(expected).length,extra:Object.keys(data).filter(k=>!(k in expected))}}
(async()=>{
 const llm=new ChatGroq({model,temperature:0,maxRetries:0,timeout:30000});
 console.log('Models',model,process.env.GROQ_EXTRACTION_MODEL);
 for(const [language,message,expected] of fixtures){
 const start=Date.now();
 let ms=null,report;
 const prepare=tool(async({fields})=>{
   const then=performance.now();
   const approved=prepareApplicationUpdate(message,{}).changes;
   const entries=fields.filter(({key,value})=>approved.some(c=>c.key===key&&c.value===value));
   ms=+(performance.now()-then).toFixed(2);
   report={model:score(Object.fromEntries(fields.map(f=>[f.key,f.value])),expected),validated:score(Object.fromEntries(entries.map(f=>[f.key,f.value])),expected)};
   return JSON.stringify({action:'review',fields:entries.map(f=>f.key)});
 },{name:'prepare_application_update',description:'Propose every explicitly stated job and employer. Never commit.',schema:z.object({fields:z.array(z.object({key:z.enum(['occupation','employer_name']),value:z.string()}))})});
 try{
 const result=await llm.bindTools([prepare],{tool_choice:'required'}).invoke([['system','Use prepare_application_update to propose all explicit values. Keep exact English spelling. Do not translate names.'],['human',message]]);
 for(const call of result.tool_calls??[])if(call.name===prepare.name)await prepare.invoke(call.args);
 console.log(JSON.stringify({language,ms:Date.now()-start,toolMs:ms,report,called:!!report}));
 }catch(e){console.log(language,'failed',e.status??e.name,Date.now()-start)}
 }
 for(const [documentType,text,expected] of docs){
 const start=Date.now(),pages=[{text,pageNumber:1}];
 const result=await extractStructuredFieldsFromText({documentType,pages});
 const data=groundedSuggestions(documentType,pages,result.status==='executed_groq'?result.output.fields:[]);
 console.log(JSON.stringify({documentType,status:result.status,ms:Date.now()-start,score:score(Object.fromEntries(Object.entries(data).map(([k,c])=>[k,c.value])),expected),missing:Object.keys(expected).filter(k=>data[k]?.value!==expected[k]),warning:result.warnings?.join(' ').match(/HTTP \d+/)?.[0]}));
 }
})().catch(e=>{console.error(e.name,e.status);process.exitCode=1});
