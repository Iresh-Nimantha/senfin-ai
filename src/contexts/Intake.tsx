import type { Scope } from '../lib/privacy';
import {clearApplicationCache,commitSnapshot,readSnapshot,syncMetadata,type Snapshot} from '../lib/onboarding/draft-sync';
import type {Proposal} from '../lib/onboarding/application-tools';
import { reconcileReplacement, type DraftChange } from '../lib/onboarding/draft-edits';
import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { mergeDraft } from '../lib/onboarding/intake';
import type { Draft } from '../lib/documents/scan';

function usePrivateDraft(owner?: string) {
  const [epoch, reset] = useState(0);
  const [privacy, manage] = useState<Scope>('detail');
  const [draft, setDraft] = useState<Draft>({});
  const [status, setStatus] = useState('Loading…');
  const [proposal, offer] = useState<Draft>({});
  const [change, offerChange] = useState<Proposal | null>(null);
  const [scanReady, announceScan] = useState<string | false>(false);
  const [view, show] = useState('');
  const current=useRef<Snapshot|null>(null);
  const live=useRef(draft);
  live.current=draft;
  const active=useRef(false);
  const generation=useRef(0);
  const [tick,wake]=useState(0);
  const [operation,setOperation]=useState('');
  const [notice,setNotice]=useState('');
  const [editable,setEditable]=useState(false);
  const pending=useRef<{text:string;context:string[]}|null>(null);
  const recent=useRef<string[]>([]);
  const channel=useRef<BroadcastChannel|null>(null);

  function install(next:Snapshot,keepEdits=false){
    current.current=next;
    setEditable(next.editable);
    setNotice('');
    if(!keepEdits){
      live.current=next.payload;
      setDraft(next.payload);
      offerChange(null);
      offer({});
      if(next.ready && next.editable)show('Application');
    }
    syncMetadata(next);
    setStatus('Saved');
    wake(n=>n+1);
  }
  async function refresh(force=false){
    if(!owner||active.current)return;
    const version=generation.current;
    const base=current.current;
    try{
      const next=await readSnapshot(owner);
      if(version!==generation.current||active.current||base!==current.current)return;
      if(base&&next.applicationId===base.applicationId&&next.revision<base.revision&&next.revision!==0)return;
      if(!force&&base&&next.revision===base.revision&&base.applicationId===next.applicationId&&next.editable===base.editable)return;
      if(!force&&base&&live.current!==base.payload){setStatus('Newer draft in another tab');return}
      install(next);
    }catch{if(force&&generation.current===version)setStatus('Cannot load draft')}
  }
  useEffect(()=>{
    if(!owner){clearApplicationCache();return}
    const sync=()=>void refresh();
    const visible=()=>{if(document.visibilityState==='visible')sync()};
    const timer=setInterval(visible,30000);
    if(typeof BroadcastChannel!=='undefined'){
      channel.current=new BroadcastChannel('senfin-sync:'+owner);
      channel.current.onmessage=event=>{
        if(event.data?.type==='deleted'){
          clearApplicationCache(owner);
          void refresh(true);
        }else sync();
      };
    }
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',visible);
    void refresh(true);
    return ()=>{
      generation.current++;
      clearInterval(timer);
      channel.current?.close();
      window.removeEventListener('focus',sync);
      document.removeEventListener('visibilitychange',visible);
      clearApplicationCache(owner);
    };
  },[owner,epoch]);
  const ready=!!owner && !!current.current && !['Cannot load draft','Loading…'].includes(status);
  async function persist(method:'PUT'|'PATCH',body:object,submitted:Draft){
    const base=current.current;
    if(!base||active.current||!base.editable)return;
    const version=generation.current;
    active.current=true;
    setOperation(method==='PATCH'?'Updating application':'Saving changes');
    setStatus('Saving…');
    setNotice('');
    try{
      const next=await commitSnapshot(method,base,body,()=>{setStatus('Verifying…');setOperation('Synchronizing application')});
      if(version!==generation.current)return;
      if(method==='PATCH' && 'expected' in body){
        const expected=body.expected as {key:string;value:string;remove:boolean}[];
        if(!expected.every(({key,value,remove})=>remove?next.payload[key]?.rejected:
          next.payload[key]?.value===value&&next.payload[key]?.confirmed))throw Error('Unverified edit');
      }
      install(next,live.current!==submitted);
      channel.current?.postMessage({type:'application.updated',applicationId:next.applicationId,revision:next.revision});
      if(method==='PATCH'){setNotice('Your application has been updated.');show('Application')}
    }catch(error){
      if(version!==generation.current)return;
      setNotice('Could not verify the change. Check the latest saved answers before retrying.');
      setStatus(error instanceof Error&&error.message==='conflict'?'Newer draft in another tab':'Save failed');
    }finally{active.current=false;setOperation('');wake(n=>n+1)}
  }
  useEffect(()=>{
    if(!ready||!editable||active.current||status!=='Saved'||current.current?.payload===draft)return;
    const timer=setTimeout(()=>void persist('PUT',{payload:draft},draft),280);
    return ()=>clearTimeout(timer);
  },[draft,ready,editable,tick,status]);
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{if(active.current||current.current&&live.current!==current.current.payload){event.preventDefault();event.returnValue=true}};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[]);
  function add(incoming:Draft,edit=false){
    if(!ready||!editable||operation==='Identifying your requested changes')return;
    setNotice('');
    if(edit)recent.current=Object.keys(incoming);
    setDraft(prev=>mergeDraft(prev,incoming,edit));
  }
  function applyScanBatch(results:{incoming:Draft;sources:string[]}[]){
    if(!ready||!editable||!results.length)return;
    setNotice('');
    setDraft(previous=>results.reduce((state,{incoming,sources})=>
      sources.length?reconcileReplacement(state,incoming,sources):mergeDraft(state,incoming),previous));
  }
  function replaceEvidence(incoming:Draft,sources:string[]){
    if(ready&&editable)setDraft(prev=>reconcileReplacement(prev,incoming,sources));
  }
  async function prepare(text:string){
    const base=current.current;
    if(!base||!editable||active.current||status!=='Saved'||draft!==base.payload){
      setNotice(!editable?'This application is read-only.':'Wait for your latest changes to save.');
      show('Application');return;
    }
    const context=change?[change,...change.others??[]].map(c=>c.key):recent.current;
    setOperation('Identifying your requested changes');
    setNotice('');
    show('Application');
    try{
      const response=await fetch('/api/intake/prepare',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({owner,revision:base.revision,applicationId:base.applicationId,text,context})});
      if(!response.ok)throw Error();
      setOperation('Validating information');
      const result=await response.json();
      if(current.current!==base||live.current!==draft||result.revision!==base.revision||result.applicationId!==base.applicationId)throw Error();
      const [first,...others]=result.changes;
      if(!first){
        offerChange(null);
        if(result.focus&&result.focus!=='Review')show('Question:'+result.focus);
        else setNotice('Select the answer you want to change in your application.');
        return;
      }
      recent.current=result.changes.map((c:DraftChange)=>c.key);
      pending.current={text,context};
      offerChange({...first,others,revision:base.revision,applicationId:base.applicationId});
    }catch{
      setNotice('Unable to prepare that edit. Check the latest draft and try again.');
      void refresh();
    }finally{setOperation('')}
  }
  function confirmChange(){
    const base=current.current;
    if(!base||!change||!pending.current||base.revision!==change.revision||base.applicationId!==change.applicationId||
       !editable||active.current||status!=='Saved'||draft!==base.payload)return false;
    const expected=[change,...change.others??[]].map(({key,value,remove})=>({key,value,remove:!!remove}));
    void persist('PATCH',{...pending.current,confirm:true,expected},draft);
    return true;
  }
  return {
    owner, prepare, refresh, notice, operation, editable,
    draft,
    privacy,
    manage,
    epoch,
    invalidate: () => {
      announceScan(false);
      offer({});
      offerChange(null);
      show(current=>current==='ClearDraft'?current:'');
      setStatus('Loading…');
      const empty = {};
      generation.current++;current.current=null;clearApplicationCache(owner);channel.current?.postMessage({type:'deleted'});
      setDraft(empty);
      reset((n) => n + 1);

    },
    change,
    offerChange,
    confirmChange,
    replaceEvidence, applyScanBatch,
    applicationId: current.current?.applicationId ?? null,
    revision: current.current?.revision??0,
    add,
    view,
    scanReady,
    announceScan,
    show,
    proposal,
    offer,
    ready,
    status: status === 'Saved' && current.current?.payload !== draft ? 'Updating…' : status,
    recover: () => {
      if(status==='Save failed'&&current.current&&live.current!==current.current.payload){
        void persist('PUT',{payload:live.current},live.current);
        return;
      }
      offerChange(null);
      void refresh(true);
    },
  };
}
// Keep the context identity stable when Vite replaces this module.
const Context: ReturnType<typeof createContext<ReturnType<typeof usePrivateDraft> | null>> =
  import.meta.hot?.data.intakeContext ?? createContext<ReturnType<typeof usePrivateDraft> | null>(null);
if (import.meta.hot) import.meta.hot.data.intakeContext = Context;
export function useIntake() {
  const context = useContext(Context);
  if (!context) throw new Error('useIntake requires an IntakeProvider. Reload the application.');
  return context;
}
function Session({ owner, children }: { owner?: string; children: ReactNode }) {
  return <Context.Provider value={usePrivateDraft(owner)}>{children}</Context.Provider>;
}
export function IntakeProvider({ children }: { children: ReactNode }) {
  const { authenticated, profile } = useAuth();
  const owner = authenticated && profile?.emailVerified ? profile.userId : undefined;
  return (
    <Session key={owner ?? 'guest'} owner={owner}>
      {children}
    </Session>
  );
}
