import type { Draft } from '../documents/scan';

export interface Snapshot {
  owner:string;
  applicationId:string|null;
  revision:number;
  editable:boolean;
  stage:string;
  payload:Draft;
  ready:boolean;
}
export interface ApplicationUpdated {type:'application.updated';applicationId:string|null;revision:number}
const prefix='senfin:application:v1:';
export function clearApplicationCache(owner?:string,except?:string){
  try{
    localStorage.removeItem('senfin_composer_draft');
    for(const key of Object.keys(localStorage)){
      if(key.startsWith(prefix+(owner?owner+':':''))&&key!==except)localStorage.removeItem(key);
    }
  }catch{}
}
export function syncMetadata(snapshot:Snapshot){
  const key=prefix+snapshot.owner+':'+(snapshot.applicationId??'draft');
  clearApplicationCache(snapshot.owner,key);
  try{
    localStorage.setItem(key,JSON.stringify({revision:snapshot.revision,stage:snapshot.stage,syncedAt:new Date().toISOString()}));
  }catch{}
}
export function samePayload(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const left=Object.entries(a).filter(([,v])=>v!==undefined);
  return left.length===Object.values(b).filter(v=>v!==undefined).length &&
    left.every(([key,value])=>Object.hasOwn(b,key)&&samePayload(value,(b as Record<string,unknown>)[key]));
}
export async function readSnapshot(owner:string):Promise<Snapshot>{
  const response=await fetch('/api/intake',{cache:'no-store'});
  if(!response.ok)throw Error('Read failed');
  const snapshot=await response.json();
  if(snapshot.owner!==owner||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||!snapshot.payload)throw Error('Invalid snapshot');
  return {...snapshot,applicationId:snapshot.applicationId??null,editable:snapshot.editable!==false,stage:snapshot.stage??'preparation'};
}
export async function commitSnapshot(method:'PUT'|'PATCH',base:Snapshot,body:object,onVerify:()=>void){
  const response=await fetch('/api/intake',{method,headers:{'Content-Type':'application/json',Accept:'text/event-stream'},
    body:JSON.stringify({...body,owner:base.owner,applicationId:base.applicationId,revision:base.revision})});
  if(!response.ok)throw Error(response.status===409?'conflict':'Write failed');
  const events=(await response.text()).split(/\r?\n\r?\n/).filter(chunk=>chunk.startsWith('event: application.updated'));
  const event:ApplicationUpdated=JSON.parse(events[0]?.split(/\r?\ndata: /)[1]??'null');
  if(event?.type!=='application.updated'||event.applicationId!==base.applicationId||event.revision!==base.revision+1)throw Error('Unverified event');
  onVerify();
  const next=await readSnapshot(base.owner);
  if(next.revision!==event.revision||next.applicationId!==event.applicationId)throw Error('conflict');
  if('payload' in body&&!samePayload(body.payload,next.payload))throw Error('Unexpected payload');
  return next;
}