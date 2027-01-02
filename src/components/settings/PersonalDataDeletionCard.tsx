import { useState } from 'react';
import { useIntake } from '../../contexts/Intake';
import { fields } from '../../lib/onboarding/intake';
import { scopes, phraseFor, type Scope } from '../../lib/privacy';
import { Button } from '../ui/button';
import { AgentActivity } from '../AgentActivity';

type Result = {
  id?: string;
  actions?: string[];
  retained?: string[];
  message?: string;
  done?: string[];
  attempted?: boolean;
};
export function PersonalDataDeletionCard({ memoryId }: { memoryId?: string }) {
  const intake = useIntake();
  const [scope, choose] = useState<Scope>(memoryId ? 'memory' : intake.privacy);
  const [target, select] = useState('');
  const [phrase, type] = useState('');
  const [result, set] = useState<Result>({});
  const [events, record] = useState<string[]>([]);
  const [busy, wait] = useState('');
  const reset = () => {
    set({});
    type('');
  };
  async function submit() {
    const execute = !!result.id;
    record([]);
    wait(execute ? 'Verifying your request' : 'Checking eligible information');
    try {
      const r = await fetch('/api/privacy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: execute ? 'application/x-ndjson' : 'application/json',
        },
        body: JSON.stringify(
          execute
            ? { id: result.id, phrase }
            : { scope, target: scope === 'detail' ? target : scope === 'memory' ? memoryId : undefined },
        ),
      });
      let data: Result | undefined;
      if (r.headers.get('content-type')?.includes('application/x-ndjson') && r.body) {
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          const lines = (buffer + chunk.value).split('\n');
          buffer = lines.pop()!;
          for (const line of lines) {
            const item = JSON.parse(line);
            if (item.step) record((prior) => [...prior, item.step]);
            if (item.result) data = item.result;
          }
        }
        if (!data) throw Error();
      } else
        data = await r
          .json()
          .catch(() => ({ message: 'Request unavailable or expired. Review again.' }));
      if (!data) throw Error();
      set({ ...data, attempted: execute || data.attempted });
    } catch {
      set({ attempted: execute, message: 'Connection lost. Reload to check what changed.' });
    } finally {
      wait('');
      type('');
      if (execute) {
        try {
          localStorage.removeItem('senfin_composer_draft');
          sessionStorage.removeItem('senfin:local-scan:' + intake.owner);
        } catch {}
        intake.invalidate();
      }
    }
  }
  const locked = !!busy || !!result.attempted;
  return (
    <section className="grid gap-3 rounded-xl border bg-surface p-4 text-sm text-foreground">
      <h3 className="font-semibold">Manage personal information</h3>
      <select
        className="w-full rounded-lg border bg-background p-2"
        aria-label="Information to manage"
        disabled={locked || !!result.id || intake.view==='ClearDraft'}
        value={scope}
        onChange={(e) => {
          choose(e.target.value as Scope);
          reset();
        }}
      >
        {Object.entries(scopes).map(([k, v]) => (
          <option key={k} value={k}>
            {k === 'memory' && memoryId ? 'Selected memory' : v}
          </option>
        ))}
      </select>
      {scope === 'detail' && (
        <select
          aria-label="Draft detail"
          className="w-full rounded-lg border bg-background p-2"
          disabled={locked || !!result.id}
          value={target}
          onChange={(e) => {
            select(e.target.value);
            reset();
          }}
        >
          <option value="">Choose a saved detail</option>
          {fields
            .filter((f) => intake.draft[f.key])
            .map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
        </select>
      )}
      {result.id && (
        <>
          <strong>{scopes[scope]} · Review changes</strong>
          <ul className="list-inside list-disc">
            {result.actions?.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p>
            Only the items above change. Account access remains available. Deletion cannot be undone.
          </p>
          <p className="text-xs">Retained or excluded · {result.retained?.join(' · ')}</p>
          <label>
            Type <strong>{phraseFor(scope)}</strong> within three minutes
            <input
              className="mt-2 w-full rounded-lg border bg-background p-2"
              autoComplete="off"
              disabled={locked}
              value={phrase}
              onChange={(e) => type(e.target.value)}
            />
          </label>
        </>
      )}
      {busy && (
        <AgentActivity
          steps={[busy, ...events].map((label, i) => ({
            label,
            status: i === events.length ? 'running' : 'completed',
          }))}
        />
      )}
      {result.done?.length ? (
        <AgentActivity steps={result.done.map((label) => ({ label, status: 'completed' }))} />
      ) : null}
      <p role="status">
        {result.message ||
          (result.done?.length ? 'Listed changes verified. Reload to refresh private data.' : '')}
      </p>
      {result.attempted ? (
        <Button onClick={() => window.location.reload()}>Reload private data</Button>
      ) : (
        <div className="flex gap-2">
          <Button
            variant={result.id ? 'destructive' : 'outline'}
            disabled={
              locked ||
              intake.status !== 'Saved' ||
              (result.id ? phrase !== phraseFor(scope) : scope === 'detail' && !target)
            }
            onClick={submit}
          >
            {result.id ? 'Confirm deletion' : 'Review changes'}
          </Button>
          {result.id && (
            <Button variant="ghost" disabled={locked} onClick={reset}>
              Cancel
            </Button>
          )}
        </div>
      )}
      {intake.status !== 'Saved' && <p>Verify your mobile number and finish saving your draft first.</p>}
    </section>
  );
}
