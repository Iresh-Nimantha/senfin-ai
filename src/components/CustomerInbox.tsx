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

export function CustomerInbox({application, inbox, close}: {
  application: string | null; inbox: ReturnType<typeof useCustomerInbox>; close: () => void;
}) {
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
    <DialogContent className="max-h-[85vh] overflow-auto">
      <DialogHeader><DialogTitle>Senfin messages</DialogTitle></DialogHeader>
      {application ? <>
        {inbox.notifications.filter(item => item.kind === 'status' && !item.archived).map(item =>
          <div key={item.id} className="rounded-lg bg-muted p-3 text-sm">
            {item.body} · {item.timestampLabel}
            {!item.read && <Button variant="ghost" onClick={() => inbox.mark(item.id)}>Mark read</Button>}
          </div>)}
        {inbox.messages.map(message => <article key={message.id} className="rounded-lg border p-3 text-sm">
          <p className="font-medium">{message.sender_kind === 'staff' ? 'Senfin' : 'You'} · {new Date(message.created_at).toLocaleString('en-GB')}</p>
          <p className="whitespace-pre-wrap break-words">{message.message_body}</p>
          {inbox.notifications.some(n => n.id === message.id && !n.read) &&
            <Button variant="ghost" onClick={() => inbox.mark(message.id)}>Mark read</Button>}
        </article>)}
        {!inbox.messages.length && <p>Messages appear here after a reviewer is assigned.</p>}
        <textarea aria-label="Reply to Senfin" className="rounded-lg border bg-background p-3" maxLength={4000}
          disabled={busy} value={body} onChange={event => {request.current = undefined; setBody(event.target.value);}} />
        <Button disabled={busy || !body.trim()} onClick={send}>{busy ? 'Sending…' : 'Send reply'}</Button>
      </> : <p>Open your application to contact your reviewer.</p>}
      <p role="status">{feedback || inbox.error}</p>
    </DialogContent>
  </Dialog>;
}
