import { useCallback, useEffect, useState } from 'react';
import { Check, Info, Loader2, Shield, Trash2 } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

interface MemoryItemView {
  id: string;
  memoryType: string;
  memoryKey: string;
  content: string;
  sourceType: string;
  updatedAtIso: string;
}

interface UserPreferencesView {
  personalizationEnabled: boolean;
  memoryExtractionEnabled: boolean;
  preferredLanguage: 'en' | 'si' | 'ta';
  responseStyle: 'concise' | 'detailed';
  explanationComplexity: 'beginner' | 'standard';
}

interface MemoryPrivacyPanelProps {
  authenticated: boolean;
  onOpenSignIn: () => void;
  onClearDraft: () => void;
  draftCleared: boolean;
}

const DEFAULT_PREFS: UserPreferencesView = {
  personalizationEnabled: true,
  memoryExtractionEnabled: true,
  preferredLanguage: 'en',
  responseStyle: 'concise',
  explanationComplexity: 'beginner',
};

function formatMemoryCategory(type: string): string {
  return type
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function MemoryPrivacyPanel({
  authenticated,
  onOpenSignIn,
  onClearDraft,
  draftCleared,
}: MemoryPrivacyPanelProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [memoryStatus, setMemoryStatus] = useState<string>('idle');
  const [items, setItems] = useState<MemoryItemView[]>([]);
  const [prefs, setPrefs] = useState<UserPreferencesView>(DEFAULT_PREFS);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const loadMemoryData = useCallback(async () => {
    if (!authenticated) {
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/memory', { credentials: 'include' });
      const data = (await resp.json()) as {
        status?: string;
        items?: MemoryItemView[];
        preferences?: UserPreferencesView | null;
        message?: string | null;
        error?: string;
      };
      if (!resp.ok) {
        setErrorMsg(data.error || 'Unable to load memory settings.');
        return;
      }
      setMemoryStatus(data.status || 'ok');
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.preferences) {
        setPrefs(data.preferences);
      }
    } catch {
      setErrorMsg('Unable to reach memory settings right now.');
    } finally {
      setLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    void loadMemoryData();
  }, [loadMemoryData]);

  const updatePref = async (patch: Partial<UserPreferencesView>) => {
    setSaving(true);
    setStatusNote(null);
    setErrorMsg(null);
    const optimistic = { ...prefs, ...patch };
    setPrefs(optimistic);
    try {
      const resp = await fetch('/api/preferences', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await resp.json()) as {
        status?: string;
        preferences?: UserPreferencesView;
        message?: string | null;
        error?: string;
      };
      if (!resp.ok) {
        setErrorMsg(data.error || 'Could not save preference.');
        return;
      }
      if (data.preferences) {
        setPrefs(data.preferences);
      }
      setStatusNote(
        data.status === 'schema_pending'
          ? 'Preference update validated; database table is awaiting migration approval.'
          : 'Preference saved.',
      );
    } catch {
      setErrorMsg('Failed to save preference.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setSaving(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const resp = await fetch(`/api/memory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!resp.ok) {
        setErrorMsg('Unable to remove memory item.');
        return;
      }
      setItems((prev) => prev.filter((item) => item.id !== id));
      setStatusNote('Memory removed and suppressed from automatic re-learning.');
    } catch {
      setErrorMsg('Network error removing memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearAll = async () => {
    setSaving(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const resp = await fetch('/api/memory/clear', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, suppressKeys: true }),
      });
      const data = (await resp.json()) as { status?: string; deletedCount?: number; error?: string };
      if (!resp.ok) {
        setErrorMsg(data.error || 'Unable to clear memories.');
        return;
      }
      setItems([]);
      setConfirmClearAll(false);
      setStatusNote(
        data.status === 'schema_pending'
          ? 'No database memory table is deployed yet; nothing needed clearing.'
          : 'Optional AI memories cleared.',
      );
    } catch {
      setErrorMsg('Network error clearing memories.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 text-xs leading-relaxed text-muted-foreground">
      {/* Data Boundary Distinction */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <Shield className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <span>How your data is separated</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-background p-2.5">
            <p className="font-medium text-foreground">AI conversational memory</p>
            <p className="mt-0.5 text-[11px]">
              Optional non-sensitive preferences (language, response length, CDS familiarity).
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-2.5">
            <p className="font-medium text-foreground">Conversation history</p>
            <p className="mt-0.5 text-[11px]">
              Your past chat threads. Deleting AI memory does not delete your chat history.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-2.5">
            <p className="font-medium text-foreground">Applicant profile</p>
            <p className="mt-0.5 text-[11px]">
              Display name, verified mobile number, and Google account identity.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-2.5">
            <p className="font-medium text-foreground">Official KYC records</p>
            <p className="mt-0.5 text-[11px]">
              NIC, bank, and application details are never stored in general AI memory.
            </p>
          </div>
        </div>
      </div>

      {!authenticated ? (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
          <p className="font-semibold text-foreground">Guest session privacy</p>
          <p>
            Guest chats stay temporary and are limited to 3 messages. No persistent personal memory or cross-session preferences are saved for guest visitors.
          </p>
          <Button size="sm" onClick={onOpenSignIn}>
            Continue with Google to manage preferences
          </Button>
        </div>
      ) : (
        <>
          {memoryStatus === 'schema_pending' && (
            <div className="flex items-start gap-2 rounded-xl border border-border bg-warning-surface p-3 text-warning-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="text-[11px]">
                Persistent memory and preference tables are prepared in review migration drafts (0004 &amp; 0009) and have not yet been applied to the live database. Controls below validate securely and will persist automatically once approved and deployed.
              </p>
            </div>
          )}

          {/* Personalization Controls */}
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <p className="font-semibold text-foreground">Personalization controls</p>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>
                <span className="block font-medium text-foreground">Personalized responses</span>
                <span className="text-[11px]">
                  Allow the assistant to adapt replies using saved non-sensitive preferences.
                </span>
              </span>
              <input
                type="checkbox"
                checked={prefs.personalizationEnabled}
                disabled={saving}
                onChange={(e) => void updatePref({ personalizationEnabled: e.target.checked })}
                className="h-4 w-4 accent-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer border-t border-border pt-3">
              <span>
                <span className="block font-medium text-foreground">Learn preferences from chats</span>
                <span className="text-[11px]">
                  Automatically save explicit style or language preferences (never sensitive KYC data).
                </span>
              </span>
              <input
                type="checkbox"
                checked={prefs.memoryExtractionEnabled}
                disabled={saving || !prefs.personalizationEnabled}
                onChange={(e) => void updatePref({ memoryExtractionEnabled: e.target.checked })}
                className="h-4 w-4 accent-primary"
              />
            </label>

            <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-medium text-foreground">Response style</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['concise', 'detailed'] as const).map((style) => (
                    <button
                      key={style}
                      type="button"
                      disabled={saving}
                      aria-pressed={prefs.responseStyle === style}
                      onClick={() => void updatePref({ responseStyle: style })}
                      className={cn(
                        'min-h-[36px] rounded-lg border px-2 text-xs font-medium capitalize transition-colors cursor-pointer',
                        prefs.responseStyle === style
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-medium text-foreground">Explanation level</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['beginner', 'standard'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      disabled={saving}
                      aria-pressed={prefs.explanationComplexity === level}
                      onClick={() => void updatePref({ explanationComplexity: level })}
                      className={cn(
                        'min-h-[36px] rounded-lg border px-2 text-xs font-medium capitalize transition-colors cursor-pointer',
                        prefs.explanationComplexity === level
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {statusNote && (
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {statusNote}
              </p>
            )}
            {errorMsg && (
              <p role="alert" className="text-[11px] text-destructive">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Saved Memory Items */}
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-foreground">Saved AI memory ({items.length})</p>
              {items.length > 0 && !confirmClearAll && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => setConfirmClearAll(true)}
                >
                  Clear all memory
                </Button>
              )}
              {confirmClearAll && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={saving}
                    onClick={() => void handleClearAll()}
                  >
                    Confirm clear
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => setConfirmClearAll(false)}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-3 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Loading saved preferences...</span>
              </div>
            ) : items.length === 0 ? (
              <p className="text-[11px]">
                No optional memory items are saved right now. Raw NIC numbers, passports, bank numbers, OTPs, and secrets are automatically blocked.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {formatMemoryCategory(item.memoryType)}
                      </p>
                      <p className="mt-0.5 break-words">{item.content}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Source: {item.sourceType.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${formatMemoryCategory(item.memoryType)} memory`}
                      disabled={saving}
                      onClick={() => void handleDeleteItem(item.id)}
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Composer Local Draft */}
      <div className="rounded-xl border border-border bg-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-foreground">Composer draft</p>
          <p>
            {draftCleared
              ? 'Local draft cleared.'
              : 'Unsent message drafts stay stored locally in your browser.'}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onClearDraft}>
          Clear draft
        </Button>
      </div>
    </div>
  );
}
