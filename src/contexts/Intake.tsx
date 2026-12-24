import type { Scope } from '../lib/privacy';
import { applyDraftChange, reconcileReplacement, type DraftChange } from '../lib/onboarding/draft-edits';
import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { addPublicBankSuggestions, mergeDraft } from '../lib/onboarding/intake';
import type { Draft } from '../lib/documents/scan';

function usePrivateDraft(owner?: string) {
  const [epoch, reset] = useState(0);
  const [privacy, manage] = useState<Scope>('detail');
  const [draft, setDraft] = useState<Draft>({});
  const [status, setStatus] = useState('Loading…');
  const [proposal, offer] = useState<Draft>({});
  const [change, offerChange] = useState<DraftChange | null>(null);
  const [scanReady, announceScan] = useState<string | false>(false);
  const [view, show] = useState('');
  const [retry, reload] = useState(0);
  const revision = useRef(0);
  const saved = useRef(draft);
  const active = useRef(false);
  const [tick, wake] = useState(0);
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    setStatus('Loading…');
    fetch('/api/intake', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!alive) return;
        if (result.owner !== owner) throw Error();
        revision.current = result.revision;
        saved.current = result.payload;
        setDraft(addPublicBankSuggestions(result.payload));
        setStatus('Saved');
      })
      .catch(() => {
        if (alive) setStatus('Cannot load draft');
      });
    return () => {
      alive = false;
    };
  }, [owner, retry]);
  const ready = !!owner && ['Saved', 'Saving…', 'Verifying…', 'Save failed'].includes(status);
  useEffect(() => {
    if (!ready || saved.current === draft || active.current || status === 'Save failed') return;
    const timer = setTimeout(async () => {
      active.current = true;
      setStatus('Saving…');
      try {
        const r = await fetch('/api/intake', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ owner, revision: revision.current, payload: draft }),
        });
        if (r.status === 409) {
          setStatus('Newer draft in another tab');
          return;
        }
        if (!r.ok) throw Error();
        const updated = await r.json();
        setStatus("Verifying…");
        const response = await fetch('/api/intake', { cache: 'no-store' });
        if (!response.ok) throw Error();
        const verified = await response.json();
        if (
          verified.owner !== owner ||
          verified.revision !== updated.revision ||
          updated.revision !== revision.current + 1
        ) {
          setStatus('Newer draft in another tab');
          return;
        }
        revision.current = verified.revision;
        saved.current = draft;
        setStatus('Saved');
      } catch {
        setStatus('Save failed');
      } finally {
        active.current = false;
        wake((n) => n + 1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [draft, owner, ready, tick, status]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saved.current !== draft) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);
  function add(incoming: Draft, edit = false) {
    if (ready) setDraft((prev) => mergeDraft(prev, incoming, edit));
  }
  function replaceEvidence(incoming: Draft, sources: string[]) {
    if (ready) setDraft((previous) => reconcileReplacement(previous, incoming, sources));
  }
  function confirmChange() {
    if (!change || status !== 'Saved' || saved.current !== draft) return false;
    const next = applyDraftChange(draft, change);
    if (!next) return false;
    setDraft(next);
    offerChange(null);
    return true;
  }
  return {
    owner,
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
      saved.current = empty;
      setDraft(empty);
      reset((n) => n + 1);
      reload((n) => n + 1);
    },
    change,
    offerChange,
    confirmChange,
    replaceEvidence,
    revision: revision.current,
    add,
    view,
    scanReady,
    announceScan,
    show,
    proposal,
    offer,
    ready,
    status: status === 'Saved' && saved.current !== draft ? 'Updating…' : status,
    recover: () => {
      offerChange(null);
      if (status === 'Save failed') setStatus('Saving…');
      else reload((n) => n + 1);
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
