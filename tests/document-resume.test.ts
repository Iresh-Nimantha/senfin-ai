import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { normalizeUploadImage } from '../src/lib/documents/client-validator';
import { scanReadiness } from '../src/lib/documents/slots';
import { validateDocumentBuffer } from '../server/documents/file-validator';
import { DocumentService } from '../server/documents/document-service';
import { confirmClassificationSchema } from '../server/documents/schemas';

test('mislabeled camera image passes server validation without changing the original bytes', async () => {
  const buffer = await sharp({create:{width:800,height:600,channels:3,background:'white'}}).png().toBuffer();
  const file = await normalizeUploadImage(new File([new Uint8Array(buffer)], 'card.jpg', {type:'image/jpeg'}));
  assert.equal(file.name, 'card.png');
  assert.equal(file.type, 'image/png');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), buffer);
  assert.equal((await validateDocumentBuffer({buffer, declaredMimeType:'image/png',
    originalFilename:file.name, documentType:'nic_front'})).ok, true);
});

test('a flagged saved bank document cannot start a scan after refresh', () => {
  const queue = ['nic_front','nic_back','selfie'].map(documentType =>
    ({documentType, state:'ready_for_extraction', preliminary:{ok:true}}));
  const bank = {id:'bank',documentType:'bank_proof',isActive:true};
  for (const lifecycleState of ['needs_confirmation','needs_replacement']) {
    assert.equal(scanReadiness({},queue,[{...bank,lifecycleState}],true).ready,false);
  }
  assert.equal(scanReadiness({},queue,[bank],true).ready,true);
});

test('cold server restores only the owner’s active document and accepts an explicit confirmation', async () => {
  const applicationId = crypto.randomUUID();
  const documentId = crypto.randomUUID();
  const owner = crypto.randomUUID();
  const row = {id:documentId, application_id:applicationId, owner_user_id:owner,
    status:'needs_review',document_type:'nic_front',original_filename:'front.png',mime_type:'image/png'};
  const db = { from(table:string) {
    const filters: Record<string,string> = {};
    const rows = () => [table === 'senfin_documents' ? row : {id:applicationId,user_id:owner,status:'draft'}]
      .filter(value => Object.entries(filters).every(([key,v]) => Reflect.get(value,key) === v));
    return { select(){return this;}, eq(k:string,v:string){filters[k]=v;return this;},
      maybeSingle(){return {data:rows()[0]};}, order(){return {data:rows()};},
      upsert(update:object){Object.assign(row,update);return {};}, insert(){return {};} };
  }};
  const service = new DocumentService(db as never, {documentUploadsEnabled:true,
    securityAuditVerified:true,groqVisionApproved:false,groqVisionModel:null,extractionPipelineEnabled:false});
  assert.equal((await service.getOwnedDocument({documentId,userId:crypto.randomUUID()})).ok,false);
  assert.equal((await service.getOwnedDocument({documentId,userId:owner})).data?.originalFilename,'front.png');
  const payload = confirmClassificationSchema.parse({applicationId, confirmedDocumentType:'nic_front',confirm:true});
  const result = await service.confirmClassification({...payload,documentId,userId:owner});
  assert.equal(result.ok,true);
  assert.equal(row.status,'queued');
  row.status = 'rejected';
  assert.equal((await service.getOwnedDocument({documentId,userId:owner})).ok,false);
});
