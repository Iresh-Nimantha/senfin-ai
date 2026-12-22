import { useState } from 'react';
import { useAuth } from '@/src/contexts/AuthContext';
import { PhoneVerificationPanel } from '@/src/components/auth/PhoneVerificationPanel';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';

const actions = {
  document_upload: 'Add documents', document_requirements: 'Choose documents',
  document_status: 'Check documents', extraction_status: 'Check documents',
  extracted_information: 'Review details', field_correction: 'Update details',
  category_confirmation: 'Confirm details', missing_information: 'Complete details',
  application_submission: 'Review before submitting', application_review: 'Review application',
  application_status: 'Check progress', correction_requests: 'View corrections',
  staff_messages: 'Open messages', notifications: 'Open messages',
  memory_management: 'Manage privacy', authentication_help: 'Open profile',
  human_support: 'Get help',
} as const;

export function ChatTask({ intent, t, onAction, onStart, hasDraft, renderPanel }: {
  renderPanel: (kind: 'documents' | 'questionnaire') => React.ReactNode;
  intent: string; t: UiDictionary; onAction: (action: string) => void;
  onStart: () => Promise<void>; hasDraft: boolean;
}) {
  const auth = useAuth();
  const [name, setName] = useState(auth.profile?.displayName ?? '');
  const [changingPhone, setChangingPhone] = useState(false);
  const [continueDraft, setContinueDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice('');
    try { await fn(); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  const registration = ['registration_start', 'registration_resume'].includes(intent);
  const phone = intent === 'phone_verification';
  const profile = intent === 'profile_management';
  const label = Object.hasOwn(actions, intent) ? actions[intent as keyof typeof actions] : null;
  if (!registration && !phone && !profile && !label) return null;
  const verified = auth.profile?.phoneVerified || auth.context?.phoneVerified;
  if (intent === 'document_upload') return renderPanel('documents');
  if (auth.authenticated && verified && hasDraft &&
      (continueDraft || ['registration_resume', 'field_correction', 'missing_information', 'category_confirmation'].includes(intent))) {
    return renderPanel('questionnaire');
  }
  const firstName = auth.profile?.displayName?.trim().split(/\s+/)[0];
  const signIn = !auth.authenticated && !intent.startsWith('document_') && intent !== 'human_support';
  return (
    <div className="mt-3 max-w-lg space-y-3 rounded-2xl border border-border bg-surface p-3 text-sm">
      {signIn ? (
        <Button size="sm" onClick={() => onAction('sign_in')}>{t.signIn} to continue</Button>
      ) : (phone || registration) && (!verified || changingPhone) ? (
        <>
          <p>{firstName ? firstName + ', ' : ''}use this secure form. Keep your code out of chat.</p>
          <PhoneVerificationPanel t={t} isChangeFlow={changingPhone} onVerified={() => {
            setChangingPhone(false);
            void auth.refreshAuthState();
          }}
            onSessionExpired={() => onAction('sign_in')} />
        </>
      ) : phone ? (
        <>
          <p>Your mobile number is verified.</p>
          <Button size="sm" variant="outline" onClick={() => setChangingPhone(true)}>Change mobile number</Button>
        </>
      ) : registration ? (
        <>
          <p>{hasDraft ? 'Continue your saved CDS application.' : 'Create a private CDS draft? You can review it before submission.'}</p>
          <Button size="sm" disabled={busy} onClick={() => hasDraft ? setContinueDraft(true) : void run(async () => { await onStart(); setContinueDraft(true); })}>
            {busy ? 'Starting…' : hasDraft ? 'Continue application' : 'Create draft'}
          </Button>
        </>
      ) : profile ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
          event.preventDefault();
          void run(async () => {
            await auth.updateProfile({ displayName: name.trim() });
            setNotice('Display name saved.');
          });
        }}>
          <label className="flex-1 text-xs">What should I call you?
            <Input className="mt-1" required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
          </label>
          <Button size="sm" disabled={busy || !name.trim()}>Save name</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onAction(intent)}>All settings</Button>
        </form>
      ) : <Button size="sm" onClick={() => onAction(intent)}>{label}</Button>}
      {notice && <p role="status" className="text-xs">{notice}</p>}
    </div>
  );
}
