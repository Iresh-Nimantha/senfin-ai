import {inspectDraft} from '../../src/lib/onboarding/intake';
import type { RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { pickActiveApplication } from '../../src/lib/auth/types';
import { APPLICANT_EDITABLE_STATUSES } from '../../src/lib/supabase/types';
import { applicationForm, applicationStages } from '../../src/lib/onboarding/application';
import { prepareApplicationUpdate, confirmApplicationUpdate } from '../../src/lib/onboarding/application-tools';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { invalidateUserCaches } from '../memory/cache';
import { draftSchema } from './draft-schema';

const scope=z.object({owner:z.string().uuid(),revision:z.number().int().nonnegative(),applicationId:z.string().uuid().nullable()});
const prepare=scope.extend({text:z.string().trim().min(1).max(3000),context:z.array(z.string().max(80)).max(200)}).strict();
const confirm=prepare.extend({confirm:z.literal(true),expected:z.array(z.object({
  key:z.string().max(80),value:z.string().max(300),remove:z.boolean()
})).min(1).max(50)}).strict();
const update=scope.extend({payload:draftSchema}).strict();

export async function getApplicationState(db:SupabaseClient,owner:string){
  const [apps,draft]=await Promise.all([
    db.from('onboarding_applications').select('id,status,updated_at,broker_code').eq('user_id',owner)
      .eq('broker_code','senfin').order('updated_at',{ascending:false}).limit(10),
    db.from('senfin_applicant_drafts').select('payload,revision').eq('user_id',owner).maybeSingle()
  ]);
  if(apps.error||draft.error)throw Error('Unavailable');
  const app=pickActiveApplication(apps.data as never[]);
  const payload=draftSchema.parse(draft.data?.payload??{});
  const form=applicationForm(payload);
  return {owner,applicationId:app?.id??null,editable:!app||APPLICANT_EDITABLE_STATUSES.includes(app.status),
    revision:draft.data?.revision??0,payload,stage:app&&!APPLICANT_EDITABLE_STATUSES.includes(app.status)?app.status:
      form.ready?'review':applicationStages(payload,form).find(stage=>!stage.complete)?.label??'preparation',
    pending:form.pending.map(field=>field.key),ready:form.ready};
}

export async function updateApplicationFields(db:SupabaseClient,state:Awaited<ReturnType<typeof getApplicationState>>,payload:typeof state.payload){
  const {owner,revision}=state;
  if(!state.editable)return null;
  const table=db.from('senfin_applicant_drafts');
  const patch={payload,revision:revision+1,updated_at:new Date().toISOString()};
  const query=revision===0?table.insert({...patch,user_id:owner}):table.update(patch).eq('user_id',owner).eq('revision',revision);
  const {data,error}=await query.select('revision,payload').maybeSingle();
  if(error && error.code!=='23505')throw Error('Write failed');
  if(error||!data||data.revision!==revision+1||!isDeepStrictEqual(data.payload,payload))return null;
  const latest=await getApplicationState(db,owner);
  if(latest.applicationId!==state.applicationId||latest.revision!==revision+1||!isDeepStrictEqual(latest.payload,payload))return null;
  await invalidateUserCaches(owner);
  return latest;
}

export const handleDraft:RequestHandler=async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{
    if(req.method!=='GET'&&!isTrustedMutationOrigin(req.headers.origin))return void res.sendStatus(403);
    const db=createSupabaseExpressClient(req,res);
    const caller=await requireAuthenticatedCaller(db);
    if(!db||!caller.emailVerified)return void res.sendStatus(403);
    const state=await getApplicationState(db,caller.userId);
    if(req.method==='GET')return void res.json(state);
    const body=(req.method==='PUT'?update:req.method==='PATCH'?confirm:prepare).safeParse(req.body);
    if(!body.success)return void res.sendStatus(400);
    const input=body.data;
    if(input.owner!==state.owner||input.applicationId!==state.applicationId||!state.editable)return void res.sendStatus(403);
    if(input.revision!==state.revision)return void res.sendStatus(409);
    let payload:typeof state.payload;
    if('text' in input){
      const result=prepareApplicationUpdate(input.text,state.payload,input.context);
      if(!('confirm' in input))return void res.json({...result,revision:state.revision,applicationId:state.applicationId});
      if(!isDeepStrictEqual(confirm.parse(input).expected,result.changes.map(({key,value,remove})=>({key,value,remove:!!remove}))))return void res.sendStatus(409);
      const next=confirmApplicationUpdate(state.payload,result.changes);
      if(!next)return void res.sendStatus(422);
      payload=draftSchema.parse(JSON.parse(JSON.stringify(next)));
    }else {
      payload=input.payload;
      const invalid=inspectDraft(payload).list.some(field=>{
        const item=payload[field.key];
        return item?.confirmed && !isDeepStrictEqual(item,state.payload[field.key]) &&
          (field.invalid || !item.value.trim() || item.rejected || item.supersededEvidence);
      });
      if(invalid)return void res.sendStatus(422);
    }
    const saved=await updateApplicationFields(db,state,payload);
    if(!saved)return void res.sendStatus(409);
    if(req.headers.accept?.includes('text/event-stream')){
      const event={type:'application.updated',applicationId:saved.applicationId,revision:saved.revision};
      res.type('text/event-stream').end('event: application.updated\ndata: '+JSON.stringify(event)+'\n\n');
    }else res.json(saved);
  }catch(error){res.sendStatus(error instanceof AuthorizationError?error.statusCode:503)}
};
