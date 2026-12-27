import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import type { AppNotification } from '../lib/notifications/types';

type Message = {id: string; sender_kind: string; message_body: string; created_at: string};
type Event = {id: string; title: string; body: string; date: string; read: boolean; archived: boolean};

export function useCustomerInbox(application: string | null, open: boolean) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [refresh, reload] = useState(0);
  useEffect(() => {
    setMessages([]);
    setNotifications([]);
    setStatus('');
    setError('');
  }, [application]);
  useEffect(() => {
    if (!application) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch('/api/intake/inbox?application=' + application, {
          cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        setStatus(data.status);
        setMessages(data.messages);
        setNotifications(data.notifications.map((event: Event) => ({
          ...event, kind: event.title === 'Message from Senfin' ? 'staff' : 'status',
          timestampLabel: new Date(event.date).toLocaleString('en-GB'), isPreviewSample: false,
        })));
        setError('');
      } catch {
        if (!controller.signal.aborted) setError('Unable to refresh your inbox.');
      }
    };
    void load();
    const timer = setInterval(load, open ? 10000 : 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [application, open, refresh]);
  async function mark(id: string, archived = false) {
    try {
      const response = await fetch('/api/intake/read', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({application,id,archived}),
      });
      if (!response.ok) throw Error();
      setNotifications(list => list.map(item => item.id === id ? {...item,read:true,archived} : item));
    } catch { setError('Could not save the notification. Try again.'); }
  }
  return {messages, notifications, error, status, mark, reload: () => reload(n => n+1)};
}

type RequestSummary = {
  correctionRequestId: string;
  applicantVisibleExplanation: string;
  correctionItems: {applicantVisibleReason: string; requiredAction: string}[];
};

function CorrectionRequests({application, inbox, onReview}: {
  application: string;
  inbox: ReturnType<typeof useCustomerInbox>;
  onReview: () => void;
}) {
  // The desk persists its applicant-facing instructions as a staff message.
  // Never derive editing permissions from message content.
  const reopened = inbox.status === 'in_progress';
  const instruction = reopened && [...inbox.messages].reverse().find(message =>
    message.sender_kind === 'staff' && (message.message_body.includes('\nPlease update: ') ||
      message.message_body.startsWith('Please review the suggested values in your draft')));
  const [requests, setRequests] = useState<RequestSummary[]>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setError('');
      try {
        const response = await fetch('/api/applications/' + encodeURIComponent(application) + '/corrections', {
          signal: controller.signal, cache: 'no-store',
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (data.schemaStatus !== 'ok' || !Array.isArray(data.requests)) throw Error();
        if (!controller.signal.aborted) setRequests(data.requests);
      } catch {
        if (!controller.signal.aborted) setError('Unable to check correction requests.');
      }
    }
    void load();
    return () => controller.abort();
  }, [application, attempt]);
  return <section aria-label="Correction requests" className="grid gap-3 break-words" aria-live="polite">
    {instruction && <article className="rounded-xl border p-4">
      <h3 className="font-semibold">Latest correction instructions from Senfin</h3>
      <p className="whitespace-pre-wrap">{instruction.message_body}</p>
      <p className="my-2">Update only the requested items. Review and confirm the application again to resubmit.</p>
      <Button onClick={onReview}>Review application</Button>
    </article>}
    {error ? <p>{error} <Button variant="outline" onClick={() => retry(n => n+1)}>Retry</Button></p>
      : !requests ? <p>Checking requests…</p>
      : !requests.length ? (instruction ? null : <p>{reopened
          ? 'Check the messages below for instructions before changing your application.'
          : 'No active correction requests.'}</p>)
      : requests.map(request => <article className="rounded-xl border p-4" key={request.correctionRequestId}>
          <h3 className="font-semibold">{request.applicantVisibleExplanation}</h3>
          <ul className="list-disc pl-5">
            {request.correctionItems.map((item,i) => <li key={i}>{item.applicantVisibleReason} {item.requiredAction}</li>)}
          </ul>
          <p className="mt-2 text-muted-foreground">Ask Senfin about this request below. A reply does not resubmit your application.</p>
        </article>)}
  </section>;
}

export function CustomerInbox({application, inbox, onReview, close}: {
  application: string | null; inbox: ReturnType<typeof useCustomerInbox>; onReview: () => void; close: () => void;
}) {
  const [showRequests, setShowRequests] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const request = useRef<string | undefined>(undefined);
  async function send() {
    setBusy(true);
    setFeedback('');
    request.current ??= crypto.randomUUID();
    try {
      const response = await fetch('/api/intake/reply', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({application, body, requestId:request.current}),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.message);
      request.current = undefined;
      setBody('');
      inbox.reload();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Check delivery before retrying.');
    } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={value => {if (!value) close();}}>
    <DialogContent className="message-sheet sm:max-w-2xl max-h-[90dvh] overflow-auto">
      <DialogHeader><DialogTitle>Senfin messages</DialogTitle></DialogHeader>
      {application ? <>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent p-3">
          <span>Application · {inbox.status?.replaceAll('_',' ') || 'Checking status'}</span>
          <Button variant="outline" aria-expanded={showRequests} onClick={() => setShowRequests(open => !open)}>Correction requests</Button>
        </div>
        {showRequests && <CorrectionRequests key={application} application={application} inbox={inbox} onReview={onReview} />}
        {inbox.notifications.filter(item => item.kind === 'status' && !item.archived).map(item =>
          <div key={item.id} className="rounded-lg bg-muted p-3 text-sm">
            {item.body} · {item.timestampLabel}
            {!item.read && <Button variant="ghost" onClick={() => inbox.mark(item.id)}>Mark read</Button>}
          </div>)}
        {inbox.messages.map(message => <article key={message.id} className={'max-w-[88%] rounded-2xl p-4 '+(message.sender_kind==='staff'?'mr-auto border bg-surface':'ml-auto bg-accent')}>
          <p className="font-medium">{message.sender_kind === 'staff' ? 'Senfin' : 'You'} · {new Date(message.created_at).toLocaleString('en-GB')}</p>
          <p className="whitespace-pre-wrap break-words">{message.message_body}</p>
          {inbox.notifications.some(n => n.id === message.id && !n.read) &&
            <Button variant="ghost" onClick={() => inbox.mark(message.id)}>Mark read</Button>}
        </article>)}
        {!inbox.messages.length && <p>Messages appear here after a reviewer is assigned.</p>}
        <textarea placeholder="Write a private reply to Senfin" aria-label="Reply to Senfin" className="rounded-lg border bg-background p-3" maxLength={4000}
          disabled={busy} value={body} onChange={event => {request.current = undefined; setBody(event.target.value);}} />
        <Button disabled={busy || !body.trim()} onClick={send}>{busy ? 'Sending…' : 'Send reply'}</Button>
      </> : <p>Open your application to contact your reviewer.</p>}
      <p role="status">{feedback || inbox.error}</p>
    </DialogContent>
  </Dialog>;
}
