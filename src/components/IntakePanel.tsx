import { AgentActivity } from './AgentActivity';
import { optionalAnswer, omitSource } from '../lib/onboarding/optional-answers';
import { displayDate } from '../lib/onboarding/dates';
import { aiEnglishTextFields, hasSriLankanScript, isProperNameField, suggestRomanSpelling } from '../lib/onboarding/english-values';
import { localArea } from '../lib/onboarding/geography';
import { cdsCategories } from '../lib/onboarding/cds-application-categories';
import { applicationForm, applicationStages } from '../lib/onboarding/application';
import { bankDirectoryLabel, bankDirectorySource } from '../lib/onboarding/bank-directory';
import { PersonalDataDeletionCard } from './settings/PersonalDataDeletionCard';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { SupportedLocale } from '../lib/i18n/dictionaries';
import { useAuth } from '../contexts/AuthContext';
import { useIntake } from '../contexts/Intake';
import {
  candidate,
  brokerName,
  evidenceChecks,
  englishAnswer,
  fields,
  inspectDraft,
  introductionAnswers,
  reusableLegalName,
  reusedLegalNameSource,
  workAnswerExamples,
} from '../lib/onboarding/intake';
import { Button } from './ui/button';
import { confirmationBatch, preparation } from '../lib/onboarding/preparation';

const formCopy = {
  en: { help: 'Ask AI for help', busy: 'Checking…', english: 'Enter the English spelling shown on your documents.', suggest: 'Suggest English spelling', translate: 'Translate with AI (sends this answer to Groq)',
    checking: 'Translating…', failed: 'Translation unavailable. Enter the English wording manually.',
    review: 'Check the English suggestion and confirm the spelling.', select: 'Select an answer',
    confirm: 'Confirm', next: 'Confirm and continue', reject: 'Reject', clear: 'Clear' },
  si: { help: 'AI සහාය ලබාගන්න', busy: 'පරීක්ෂා කරමින්…', english: 'ඔබගේ ලේඛනවල ඇති පරිදි ඉංග්‍රීසියෙන් ඇතුළත් කරන්න.', suggest: 'ඉංග්‍රීසි අක්ෂර යෝජනා කරන්න', translate: 'AI මඟින් පරිවර්තනය කරන්න (මෙම පිළිතුර Groq වෙත යවයි)',
    checking: 'පරිවර්තනය කරමින්…', failed: 'පරිවර්තනය කළ නොහැක. ඉංග්‍රීසි පිළිතුර ඇතුළත් කරන්න.',
    review: 'ඉංග්‍රීසි යෝජනාව පරීක්ෂා කර තහවුරු කරන්න.', select: 'පිළිතුරක් තෝරන්න',
    confirm: 'තහවුරු කරන්න', next: 'තහවුරු කර ඉදිරියට යන්න', reject: 'ප්‍රතික්ෂේප කරන්න', clear: 'ඉවත් කරන්න' },
  ta: { help: 'AI உதவி பெறவும்', busy: 'சரிபார்க்கிறது…', english: 'உங்கள் ஆவணங்களில் உள்ளபடி ஆங்கிலத்தில் உள்ளிடவும்.', suggest: 'ஆங்கில எழுத்தை பரிந்துரைக்கவும்', translate: 'AI மூலம் மொழிபெயர்க்கவும் (இந்த பதில் Groq க்கு அனுப்பப்படும்)',
    checking: 'மொழிபெயர்க்கப்படுகிறது…', failed: 'மொழிபெயர்ப்பு கிடைக்கவில்லை. ஆங்கிலத்தில் உள்ளிடவும்.',
    review: 'ஆங்கில பரிந்துரையைச் சரிபார்த்து உறுதிப்படுத்தவும்.', select: 'ஒரு பதிலைத் தேர்ந்தெடுக்கவும்',
    confirm: 'உறுதிப்படுத்தவும்', next: 'உறுதிப்படுத்தி தொடரவும்', reject: 'நிராகரிக்கவும்', clear: 'அகற்றவும்' },
} satisfies Record<SupportedLocale, Record<string, string>>;

const changeCopy = {
  en: { review: 'Check the proposed value, then choose Confirm and save or type CONFIRM in chat.',
    current: 'Current', proposed: 'Proposed', save: 'Confirm and save', cancel: 'Cancel', remove: 'Confirm removal', blank: 'Blank' },
  si: { review: 'යෝජිත පිළිතුර පරීක්ෂා කර තහවුරු කරන්න. ඔබට සංවාදයේ “තහවුරු කරන්න” ලෙසද ලිවිය හැක.',
    current: 'දැනට', proposed: 'යෝජිත පිළිතුර', save: 'තහවුරු කර සුරකින්න', cancel: 'අවලංගු කරන්න', remove: 'ඉවත් කිරීම තහවුරු කරන්න', blank: 'හිස්' },
  ta: { review: 'பரிந்துரைத்த பதிலைச் சரிபார்த்து உறுதிப்படுத்தவும். உரையாடலில் “உறுதிப்படுத்து” என்றும் எழுதலாம்.',
    current: 'தற்போதைய பதில்', proposed: 'பரிந்துரை', save: 'உறுதிப்படுத்திச் சேமிக்கவும்', cancel: 'ரத்து செய்', remove: 'நீக்குவதை உறுதிப்படுத்தவும்', blank: 'காலி' },
};

function RegistrationSteps({step,language}:{step:number;language:SupportedLocale}){
  const labels={
    en:['Verify','Add documents','Review details','Complete application'],
    si:['තහවුරු කරන්න','ලේඛන එක් කරන්න','තොරතුරු බලන්න','අයදුම්පත සම්පූර්ණ කරන්න'],
    ta:['சரிபார்க்கவும்','ஆவணங்களைச் சேர்க்கவும்','விவரங்களைப் பார்க்கவும்','விண்ணப்பத்தை முடிக்கவும்']
  }[language];
  return <ol className="registration-steps" aria-label="Registration progress">{labels.map((name,i)=>
    <li key={name} aria-current={i===step?'step':undefined}><span>{i+1}</span>{name}</li>)}</ol>
}

function EvidenceCheck() {
  const { draft } = useIntake();
  const check = evidenceChecks(draft);
  return <div className="space-y-2 rounded-xl bg-muted p-3 text-sm break-words">
    <p>Broker · {brokerName}</p>
    {check.name && <p>Legal name and bank holder · {check.name === 'aligned'
      ? 'Names match' : check.name === 'compatible_confirm_required'
      ? 'Similar names. Check the printed initials and confirm both spellings.'
      : 'Review both names before continuing.'}</p>}
    {check.residence && <p>Residential address · {check.residence}</p>}
    {check.mailing && <p>Bank mailing address · {check.mailing}</p>}
    {check.sameAddress !== undefined && <p>{check.sameAddress
      ? 'The addresses match after formatting.'
      : 'The addresses differ. Check your current residence and choose your correspondence address separately.'}</p>}
  </div>;
}

export function DraftStatus() {
  const { status, recover } = useIntake();
  return (
    <span role="status" className="text-xs text-muted-foreground">
      {status}
      {['Cannot load draft', 'Save failed', 'Newer draft in another tab'].includes(status) && (
        <Button size="sm" variant="outline" onClick={recover}>
          {status.startsWith('Newer') ? 'Discard local edits and reload' : 'Retry'}
        </Button>
      )}
    </span>
  );
}

function sensitiveField(key:string){
  return [
          'nic_number',
          'dividend_bank_account',
          'tin_number',
          'passport_number',
          'foreign_tax_id',
          'existing_cds_details',
          'us_tin',
        ].includes(key) || /(?:_id_number|passport_number|existing_cds_(?:prefix|suffix))$/.test(key);
}

function Details({
  keys,
  question = false,
  language,
  onEdit,
  suggestion,
}: {
  suggestion?: ReturnType<typeof candidate>;
  keys: string[];
  question?: boolean;
  language: SupportedLocale;
  onEdit?: (key: string) => void;
}) {
  const { draft, add } = useIntake();
  const legalName = reusableLegalName(draft);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [translating, setTranslating] = useState('');
  const [translationNote, setTranslationNote] = useState('');
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const copy = formCopy[language];
  const { nic, list } = inspectDraft(draft);
  const rows = list.filter((field) => field.key !== 'selected_broker' && keys.includes(field.key));
  return (
    <div className="space-y-3 text-sm">
      {!question && keys.includes('nic_number') && nic.ok && (
        <p className="rounded-xl bg-primary/10 p-3">
          NIC · {nic.format === 'old_9_vx' ? 'Old' : 'New'} format · {nic.encodedDateOfBirth} · Age{' '}
          {nic.ageYears} · Encoded sex {nic.encodedGender}. Identity unverified.
        </p>
      )}
      {rows.map((f) => {
        const item = draft[f.key] ?? suggestion,
          value = item?.value ?? '';
        const sensitive = sensitiveField(f.key);
        const hidden = sensitive && Boolean(value) && !revealed.includes(f.key);
        const label = f.template?.label[language] ?? f.label;
        const choiceLabel = (o: { value: string; label: string }) =>
          f.template?.allowedOptions.find((choice) => choice.value === o.value)?.label[language] ??
          o.label;
        const input = 'mt-2 w-full rounded-lg border border-border bg-background p-2 text-base';
        const applyEnglish = (value: string, source: string) => {
          const original = draftRef.current[f.key];
          if (!original || original.value !== item?.value) return;
          add({ [f.key]: { ...original, value, original: original.original || original.value,
            source: original.page ? original.source : source, confirmed: false, confirmedAt: undefined } }, true);
          setTranslationNote(copy.review);
        };
        const suggestEnglish = () => {
          const value = (['residential_city','correspondence_city','employer_location'].includes(f.key)
            ? localArea(item?.value ?? '')?.town : undefined) ?? suggestRomanSpelling(item?.value ?? '');
          if (value) applyEnglish(value, 'English spelling suggestion');
          else setTranslationNote(copy.failed);
        };
        const translateEnglish = async () => {
          if (!item?.value || translating) return;
          setTranslating(f.key);
          setTranslationNote('');
          try {
            const response = await fetch('/api/intake/translate', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ key: f.key, value: item.value, consent: true }),
            });
            if (!response.ok) throw Error();
            const result = await response.json();
            if (typeof result.value !== 'string' || !englishAnswer(result.value)) throw Error();
            applyEnglish(result.value, 'AI English suggestion');
          } catch { setTranslationNote(copy.failed); }
          finally { setTranslating(''); }
        };
        const update = (v: string) => {
          onEdit?.(f.key);
          add(
            {
              [f.key]: {
                ...candidate(v),
                original: item?.source === 'Your answer' ? v : item?.original || v,
                source: item?.page ? item.source : 'Your answer',
                page: item?.page,
                documentId: item?.documentId,
                alternativeDocumentId: item?.alternativeDocumentId,
                confidence: item?.confidence,
                previousValue: item?.previousValue,
                previousSource: item?.previousSource,
                conflict: item?.conflict,
                alternativeSource: item?.alternativeSource,
                alternativePage: item?.alternativePage,
                alternativeOriginal: item?.alternativeOriginal,
                alternativeConfidence: item?.alternativeConfidence,
              },
            },
            true,
          );
        };
        const date = f.key.endsWith('date') || f.key === 'date_of_birth';
        const confirm = (v: string) =>
          add(
            {
              [f.key]: {
                ...item,
                value: v.trim(),
                confirmed: true,
                confirmedAt: new Date().toISOString(),
                supersededEvidence: undefined,
                conflict: undefined,
                alternativeSource: undefined,
                alternativeDocumentId: undefined,
                alternativePage: undefined,
                alternativeConfidence: undefined,
                alternativeOriginal: undefined,
              },
            },
            true,
          );
        return (
          <section key={f.key} className="space-y-2 rounded-xl border border-border p-3">
            {!question && item?.confirmed && <p className="text-xs text-muted-foreground">Confirmed</p>}
            <div className="block font-medium">
              {label}
              {hidden ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span aria-label={label + ' ending ' + value.slice(-4)}>••••{value.slice(-4)}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRevealed((previous) => [...previous, f.key])}
                  >
                    Show and edit {label.toLowerCase()}
                  </Button>
                </div>
              ) : f.choices.length > 0 && f.choices.length <= 7 ? (
                <span className="mt-2 flex flex-wrap gap-2" role="group" aria-label={label}>
                  {f.choices.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={value === o.value}
                      className="min-h-11 rounded-xl border px-4 text-sm aria-pressed:border-primary aria-pressed:bg-primary/15 focus-visible:ring-2"
                      onClick={() => update(o.value)}
                    >
                      {choiceLabel(o)}
                    </button>
                  ))}
                </span>
              ) : f.choices.length ? (
                <select
                  aria-label={label}
                  className={input}
                  value={value}
                  onChange={(e) => update(e.target.value)}
                >
                  <option value="">{copy.select}</option>
                  {f.choices.map((o) => (
                    <option key={o.value} value={o.value}>
                      {choiceLabel(o)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={label}
                  type={date ? 'date' : 'text'}
                  className={input}
                  value={value}
                  inputMode={
                    f.key === 'expected_annual_investment'
                      ? 'decimal'
                      : f.key === 'dividend_bank_account'
                        ? 'numeric'
                        : 'text'
                  }
                  maxLength={f.template?.validationRules.maxLength ?? 300}
                  onChange={(e) => update(e.target.value)}
                />
              )}
            </div>
            {value && hasSriLankanScript(value) && !hidden && (
              <div className="space-y-2">
                {isProperNameField(f.key) && <Button type="button" size="sm" variant="outline" onClick={suggestEnglish}>{copy.suggest}</Button>}
                {aiEnglishTextFields.has(f.key) && <Button type="button" size="sm" variant="outline"
                  disabled={!!translating} onClick={() => void translateEnglish()}>
                  {translating === f.key ? copy.checking : copy.translate}
                </Button>}
                <p className="text-xs">{copy.english}</p>
              </div>
            )}
            {translationNote && <p role="status" className="text-xs">{translationNote}</p>}
            {[
              'fatca_us_person',
              'pep_family_associate',
              'pep_close_associate',
              'pep_relationship',
            ].includes(f.key) && (
              <p className="text-xs">
                Draft screening only. Staff will provide the official declaration.
              </p>
            )}
            {f.template?.isComplianceQuestion && <p>{f.template.description[language]}</p>}
            {f.key === 'date_of_birth' && value && <p>{displayDate(value)}</p>}
            {item?.supersededEvidence && (
              <p role="status">
                This answer came from an earlier document. Check it against the replacement.
              </p>
            )}
            {item?.value && !hidden && (
              <details className="break-words text-xs text-muted-foreground">
                <summary className="cursor-pointer">Source details</summary>
                <p>
                  {item.source.replaceAll('_', ' ')}
                  {item.page ? ' · page ' + item.page : ''}
                  {item.confidence != null && item.confidence < 75
                    ? ' · Unclear page, check carefully'
                    : ''}
                  {item.original !== value ? ' · Original ' + item.original : ''}
                </p>
                {item.corroboration?.map((ref,index)=><p key={index}>Also found in {ref.source.replaceAll('_',' ')} · page {ref.page}</p>)}
              </details>
            )}
            {item?.conflict && hidden && <p role="alert">Different values found · ••••{value.slice(-4)} and ••••{item.conflict.slice(-4)}. Reveal to compare.</p>}
            {item?.conflict && !hidden && (
              <div className="break-words rounded-lg bg-muted p-2">
                <strong>{f.key==='occupation'?'Which occupation is current?':f.key==='residential_address_line1'?'Which is your current residential address?':'Which answer matches your documents?'}</strong>
                <div className="grid gap-2 py-3 sm:grid-cols-2">
                  {[[item.source,value],[item.alternativeSource,item.conflict]].map(([source,answer],i)=>
                    <div className="rounded-xl border bg-surface p-3" key={i}><small>{source?.split(' · ')[0].replaceAll('_',' ')}</small><p>{answer}</p></div>)}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    add(
                      {
                        [f.key]: {
                          ...candidate(item.conflict!, item.alternativeSource),
                          page: item.alternativePage,
                          documentId: item.alternativeDocumentId,
                          original: item.alternativeOriginal ?? item.conflict!,
                          confidence: item.alternativeConfidence,
                        },
                      },
                      true,
                    )
                  }
                >
                  Use alternative
                </Button>
              </div>
            )}
            {!value && workAnswerExamples[f.key] && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Choose an example that applies or enter your own answer.
                </p>
                <div className="flex flex-wrap gap-2">
                  {workAnswerExamples[f.key].map((example) => (
                    <Button
                      key={example}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => update(example)}
                    >
                      {example}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {f.key === 'account_type' && !value && (
              <p className="text-xs text-muted-foreground">
                Enter the type shown on your statement, passbook or banking app. The public branch directory cannot check your account type.
              </p>
            )}
            {f.key === 'existing_cds' && (
              <p className="text-xs text-muted-foreground">
                Choose Yes if you already hold a CDS account with any participant. If you are unsure, check with your broker or use <a className="underline" href="https://mycds.cds.lk/login" target="_blank" rel="noreferrer">CDS e-Connect</a>.
              </p>
            )}
            {item?.source === bankDirectoryLabel && (
              <a className="text-xs underline" href={bankDirectorySource} target="_blank" rel="noreferrer">
                {bankDirectoryLabel}
              </a>
            )}
            {!value &&
              legalName &&
              ((f.key === 'account_holder_name' &&
                !draft.additional_account_holder?.value &&
                draft.account_ownership?.value.toLowerCase() !== 'joint') ||
                (f.key === 'business_name' && draft.employment_status?.value === 'self_employed')) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => add({ [f.key]: candidate(legalName, reusedLegalNameSource) }, true)}
                >
                  {f.key === 'account_holder_name'
                    ? 'Use my legal name for my own bank account'
                    : 'I trade under my legal name'}
                </Button>
              )}
            {f.invalid && (
              <p role="alert">
                {!englishAnswer(value)
                  ? copy.english
                  : (f.template?.validationRules.patternMessage?.[language] ??
                    'Check this value and its format.')}
              </p>
            )}
            {(item || question) && (
              <div className="flex flex-wrap gap-2">
                {f.status !== 'Confirmed' && (
                  <Button
                    size="sm"
                    disabled={hidden || !value.trim() || f.invalid}
                    onClick={() => confirm(value)}
                  >
                    {item?.conflict
                      ? 'Keep current'
                      : f.template?.isComplianceQuestion
                        ? 'Confirm declaration'
                        : question
                          ? copy.next
                          : copy.confirm}
                  </Button>
                )}
                {item && !item.rejected && Boolean(value) && !hidden && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => add({ [f.key]: { ...candidate(''), rejected: true } }, true)}
                  >
                  {item.confirmed ? copy.clear : copy.reject}
                  </Button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

type ReviewActions = {
  live: boolean;
  brokerStatus: string;
  onSubmitted: () => void;
  onMessages: () => void;
  startApplication: () => Promise<void>;
};

function ApplicationCard({ language, applicationId, documents, live, brokerStatus, onSubmitted, onMessages, startApplication }:
  ReviewActions & { language: SupportedLocale; applicationId?: string | null; documents: () => void }) {
  const { draft, add, revision, status, show } = useIntake();
  const form = applicationForm(draft);
  const stages = applicationStages(draft, form);
  const [review, setReview] = useState<{
    revision: number; draftRevision: number; issues: string[];
    email?: string; mobile?: string; advice?: {field:string;tip:string; language:SupportedLocale} | null;
    files: {id: string; original_filename: string; document_type: string}[];
  }>();
  const [consent, setConsent] = useState(false);
  const [advice, setAdvice] = useState<{field:string; tip:string; language:SupportedLocale; revision:number}>();
  const [checking, setChecking] = useState(false);
  async function askForHelp(field?:string) {
    setChecking(true);
    try {
      const response = await fetch('/api/intake/advice', {
        method: 'POST', headers: {'Content-Type':'application/json', 'Accept-Language': language},
        body: JSON.stringify({application: applicationId, draftRevision: revision, field}),
      });
      const result = await response.json();
      if (!response.ok || !result.advice) throw Error();
      setAdvice({...result.advice, revision:result.revision});
    } catch { tell('Use the field instructions below to continue.'); }
    finally { setChecking(false); }
  }
  const [submitted, setSubmitted] = useState('');
  const [busy, wait] = useState(false);
  const [notice, tell] = useState('');
  const [editing, edit] = useState('');
  const { profile } = useAuth();
  const { context } = useAuth();
  const [showOptional, setShowOptional] = useState(false);
  const options = new Map(form.rows.map(row => [row.key, optionalAnswer(row, draft,
    profile?.emailVerified ? profile.email : null)]));
  const suggestions = [...options.values()].filter(option => option?.kind === 'suggestion').length;
  const guidance = advice?.language === language && advice.revision === revision && status === 'Saved' ? advice : undefined;
  const next = form.next;
  const quickConfirm = confirmationBatch(draft, form.pending.filter(row => !row.issue &&
    !/(?:number|account|tin|passport|existing_cds)/.test(row.key)).map(row => row.key));
  useEffect(() => {
    setReview(undefined);
    setConsent(false);
    tell('');
  }, [revision]);
  async function save() {
    wait(true);
    tell('');
    try {
      if (!applicationId) {
        await startApplication();
        return;
      }
      const response = review
        ? await fetch('/api/intake/review', {
            method: 'POST', headers: {'Content-Type':'application/json', 'Accept-Language': language},
            body: JSON.stringify({ application: applicationId, draftRevision: revision,
              revision: review.revision, documents: review.files.map(file => file.id),
              consent: 'senfin-review-v1' }),
          })
        : await fetch('/api/intake/review?application=' + applicationId, {cache:'no-store', headers: {'Accept-Language': language}});
      const result = await response.json();
      if (response.status === 422 && review && Array.isArray(result.issues)) {
        setReview({...review,issues:result.issues,advice:result.advice});
        setConsent(false);
        return;
      }
      if (!response.ok) throw Error(result.message || 'Unable to check this application.');
      if (review && !['submitted','under_review','approved','rejected'].includes(result.status))
        throw Error('Submission could not be verified. Refresh your application before retrying.');
      if (['submitted','under_review','approved','rejected'].includes(result.status)) {
        setSubmitted(result.status);
        onSubmitted();
      } else if (result.draftRevision === revision) {
        setReview(result);
        setConsent(false);
      } else throw Error('Your draft changed. Reload and review the latest answers.');
    } catch (error) {
      setReview(undefined);
      setConsent(false);
      tell(error instanceof Error ? error.message : 'Unable to verify the application.');
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (brokerStatus === 'in_progress') setSubmitted('');
  }, [brokerStatus]);
  const finalStatus = ['under_review', 'approved', 'rejected'].includes(brokerStatus)
    ? brokerStatus : submitted || brokerStatus || context?.applicationStatus || '';
  if (['submitted','under_review','approved','rejected'].includes(finalStatus)) {
    return <section className="grid gap-3 py-4 text-sm">
      <h3 className="font-semibold">Senfin Securities Limited</h3>
      <p role="status">{finalStatus === 'submitted' ? 'Submitted for review' : finalStatus.replaceAll('_',' ')}</p>
      <p>Application · SF-{applicationId?.slice(0,8).toUpperCase()}</p>
      <Button onClick={onMessages}>Messages and review updates</Button>
    </section>;
  }
  return (
    <section lang="en" className="mt-4 grid gap-4 text-sm">
      <p className="text-muted-foreground">
        English application · {Object.keys(form.details).length} accepted answers. Your private draft
        saves separately from the broker application.
      </p>
      <p className="break-words text-xs text-muted-foreground">
        {profile?.emailVerified ? profile.email : 'Verify your email'} · {draft.mobile_number?.value || profile?.phoneNumber}
      </p>
      {form.details.occupation === form.details.employment_status && form.details.occupation && (
        <p>Occupation will use your stated status · {form.details.occupation}</p>
      )}
      <EvidenceCheck />
      <DraftStatus />
      <RegistrationSteps language={language} step={review || form.ready ? 3 : stages[0].remaining ? 1 : 2}/>
      {!review && <div className="flex flex-wrap items-center justify-between gap-3">
        <strong>{form.pending.length} answers to check</strong>
        <button className="underline" onClick={()=>show('Missing')}>What’s missing?</button>
      </div>}
      <label className="grid gap-1 font-medium">
        CDS account category
        <select className="min-h-10 rounded-lg border bg-background px-3 font-normal" value={form.category ?? ''}
          disabled={status!=='Saved'||busy||!!review} onChange={event=>{
            edit('');
            add({applicant_category:{...candidate(event.target.value),confirmed:true,confirmedAt:new Date().toISOString()}},true);
          }}>
          <option value="" disabled>Choose an account category</option>
          {Object.entries(cdsCategories).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <div role="status" className="rounded-xl bg-accent p-3">
        {form.ready && status==='Saved' ? 'Answers ready for review' : 'Draft preparation in progress'}
        {context?.applicationStatus && <p>Broker status · {context.applicationStatus.replaceAll('_',' ')}</p>}
      </div>
      <details>
        <summary className="cursor-pointer">Document checklist</summary>
        <ul className="list-inside list-disc">{form.documentChecklist.map(name=><li key={name}>{name}</li>)}{live && form.canSaveToBroker && <li>Selfie</li>}</ul>
      </details>
      <div className="flex flex-wrap gap-2">
        {live && !applicationId && <Button disabled={busy || status !== 'Saved'} onClick={save}>Create broker application</Button>}
        <Button variant="outline" disabled={busy} onClick={async () => {
          if (live && !applicationId) {
            wait(true);
            try { await startApplication(); } catch { tell('Unable to create the application. Try again.'); return; }
            finally { wait(false); }
          }
          documents();
        }}>Add documents for this application</Button>
        {applicationId && <Button variant="outline" onClick={onMessages}>Messages</Button>}
      </div>
      {next && !review && (
        <div className="rounded-xl bg-accent p-3">
          <p className="mb-2 font-medium">Next detail · {next.label}</p>
          {next.issue && <p role="alert">{next.issue}</p>}
          {guidance?.field === next.key && <p role="status">{guidance.tip}</p>}
          {applicationId && <Button variant="outline" size="sm" disabled={checking || status !== 'Saved'} onClick={()=>void askForHelp(next.key)}>{checking ? formCopy[language].busy : formCopy[language].help}</Button>}
          <div data-question={next.key}><Details language={language} keys={[next.key]} question key={next.key} /></div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Optional details · {suggestions} suggested from your answers. Confirm a value, edit it or leave it out. Omitted details are excluded from the application.</p>
      <label className="flex items-center gap-2"><input type="checkbox" checked={showOptional} onChange={event=>setShowOptional(event.target.checked)}/> Show optional fields</label>
      {form.blockers.map((message) => (
        <p role="alert" key={message}>
          {message}
        </p>
      ))}
      {Array.from(new Set(form.rows.map((r) => r.group))).map((group) => {
        const rows = form.rows.filter((r) => r.group === group && (r.needed || r.value ||
          (!review && (showOptional || options.get(r.key)?.kind==='suggestion' || ['mobile_number','communication_method'].includes(r.key)))));
        if (!rows.length) return null;
        return (
          <details key={group} className="answer-section rounded-xl border px-4" open={!!review || rows.some(r => options.get(r.key)?.kind === 'suggestion') || undefined}>
            <summary className="cursor-pointer font-medium capitalize">
              {({tax_tin:'Tax information',bank:'Bank details',personal:'Personal details',financial:'Financial details',compliance:'Declarations'} as Record<string,string>)[group] ?? group.replaceAll('_', ' ')} · {rows.filter(r => r.accepted || options.get(r.key)?.kind === 'omitted').length}/{rows.length} reviewed
            </summary>
            {rows.map((r) => {
              const option = options.get(r.key);
              return (
              <div key={r.key} data-field={r.key} className="mt-3 border-t pt-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 break-words">
                    <p className="text-xs text-muted-foreground">{r.label}{!r.needed && !['mobile_number','communication_method'].includes(r.key) && ' · Optional'}</p>
                    {r.value
                      ? !review &&
                        /nic_number|account_number|tax_id|tin_number|passport_number|existing_cds_details|_id_number|us_tin|existing_cds_(?:prefix|suffix)/.test(
                          r.applicationKey,
                        )
                        ? '•••• ' + r.value.slice(-4)
                        : (review && r.applicationKey === 'account_number'
                          ? form.details.account_number
                          : r.key === 'date_of_birth' ? displayDate(r.value) : r.choices.find((c) => c.value === r.value)?.label ?? r.value)
                      : option?.text ?? 'Answer required'}
                    {option?.kind === 'suggestion' && <p className="text-xs text-muted-foreground">
                      Suggested from {option.parent.replaceAll('_',' ')}
                    </p>}
                    {r.value && !r.accepted && (
                      <p className="text-xs text-muted-foreground">Suggested · Review and confirm</p>
                    )}
                  </div>
                  {!review && r.key !== 'selected_broker' && (
                    <div className="flex flex-wrap gap-1">
                    {option?.kind === 'suggestion' && editing !== r.key && (
                      <Button size="sm" onClick={() => add({[r.key]: {
                        ...option.answer, confirmed: true, confirmedAt: new Date().toISOString(),
                      }}, true)}>Confirm</Button>
                    )}
                    {option && option.kind !== 'omitted' && editing !== r.key && !['mobile_number','communication_method'].includes(r.key) && (
                      <Button size="sm" variant="outline" onClick={() => add({[r.key]: {
                        ...candidate('', omitSource), rejected: true, confirmedAt: new Date().toISOString(),
                      }}, true)}>{option.kind === 'omit' ? 'Confirm omission' : 'Leave out'}</Button>
                    )}
                    {r.value && !r.accepted && editing !== r.key && (
                      quickConfirm[r.key] && !draft[r.key]?.supersededEvidence
                        ? <Button size="sm" onClick={() => add(confirmationBatch(draft, [r.key]), true)}>Confirm</Button>
                        : <Button size="sm" onClick={() => edit(r.key)}>Review and confirm</Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => edit(editing === r.key ? '' : r.key)}
                    >
                      {editing === r.key ? 'Close' : 'Edit'}
                    </Button>
                    </div>
                  )}
                </div>
                {editing === r.key && !review && applicationId && (
                  <div className="my-2 space-y-2">
                    <Button variant="outline" size="sm" disabled={checking || status !== 'Saved'}
                      onClick={()=>void askForHelp(r.key)}>{checking ? formCopy[language].busy : formCopy[language].help}</Button>
                    {guidance?.field === r.key && <p role="status">{guidance.tip}</p>}
                  </div>
                )}
                {editing === r.key && !review && <Details language={language} keys={[r.key]} question suggestion={option?.kind === 'suggestion' ? option.answer : undefined} />}
              </div>
              );
            })}
          </details>
        );
      })}
      {form.category === 'resident_individual' && draft.dividend_bank_account?.value.length === 15 && (
        <p className="text-xs text-muted-foreground">The CSE Mobile App format uses digits 4–15. Your evidence retains the full number.</p>
      )}
      {live && applicationId && form.ready && (
        <div className="grid gap-3">
          {review && <div className="grid gap-3 rounded-xl bg-accent p-3">
            <h3 className="font-semibold">Review your answers and documents</h3>
            <p>Contact email · {review.email || 'Verification required'}</p>
            <p>Mobile number · {review.mobile || 'Answer required'}</p>
            {review.advice?.language === language && <p>{review.advice.tip}</p>}
            {review.files.map(file => <p key={file.id}>{file.document_type.replaceAll('_',' ')} · {file.original_filename}</p>)}
            {review.issues.map(issue => <p key={issue} role="alert">{issue}</p>)}
            {!review.issues.length && <label className="flex items-start gap-2">
              <input type="checkbox" disabled={busy} checked={consent} onChange={event => setConsent(event.target.checked)} />
              I confirm that the information and documents are accurate and complete. I consent to Senfin Securities Limited
              processing my personal details and documents for CDS application review. I request broker review of this application.
            </label>}
          </div>}
          <Button disabled={busy || status !== 'Saved' || !!review && (!consent || !!review.issues.length)}
            onClick={save}>{review ? (busy ? 'Submitting…' : 'Submit') : 'Review before submitting'}</Button>
          {review && <Button variant="ghost" disabled={busy} onClick={() => setReview(undefined)}>Back to editing</Button>}
        </div>
      )}
      <p role="status">{busy ? 'Checking application…' : notice}</p>
      <Button variant="outline" onClick={() => show('Review')}>
        Back to document review
      </Button>
    </section>
  );
}

export function IntakePanel({
  applicationId,
  onAccepted,
  documents,
  language,
  ...reviewActions
}: ReviewActions & {
  applicationId?: string | null;
  onAccepted: () => void;
  documents: () => void;
  language: SupportedLocale;
}) {
  const editCopy = changeCopy[language];
  const { profile } = useAuth();
  const {
    draft,
    add,
    ready,
    scanReady,
    announceScan,
    view,
    show,
    proposal,
    offer,
    change,
    offerChange,
    confirmChange, operation, notice: mutationNotice,
    status,
  } = useIntake();
  const reducedMotion = useReducedMotion();
  const [text, setText] = useState('');
  const [role, setRole] = useState('');
  const [editingEvidence,setEditingEvidence]=useState('');
  useEffect(()=>setEditingEvidence(''),[view]);
  const [workStatus, setWorkStatus] = useState('');
  const [note, setNote] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const state = preparation(draft);
  const hasProposal = Boolean(change) || Object.keys(proposal).length > 0;
  const complete = state.answersComplete && status === 'Saved';
  useEffect(() => {
    if (complete && ['Next','Review','Readiness'].includes(view)) show('Application');
  }, [complete, view, show]);
  useEffect(() => {
    if ((view && !view.startsWith('Question:')) || hasProposal) heading.current?.focus();
  }, [view, hasProposal]);
  if (!profile?.emailVerified || (!view && !hasProposal)) return null;

  const preparing = view === 'Prepare';
  const completing = view === 'Next' || view.startsWith('Question:');
  const summary = view === 'Readiness';
  const missing = view === 'Missing';
  const focused = !preparing && !completing && !summary && !missing;
  const scope = state.review.filter((field) =>
    view === 'Suggestions'
      ? state.gaps.suggestions.some((item) => item.key === field.key)
      : !state.groups.some((group) => group.groups.includes(view)) || field.group === view,
  );
  const scopedFields = state.list.filter(
    (field) => field.group === view && field.required && field.status !== 'Confirmed',
  );
  const step = preparing ? 1 : summary || view === 'Complete' ? 3 : 2;
  const openDocuments = async () => {
    if (reviewActions.live && !applicationId) {
      try { await reviewActions.startApplication(); }
      catch { setNote('Unable to create the broker application. Please retry.'); return; }
    }
    show('');
    documents();
  };

  return (
    <section
      aria-labelledby="intake-heading"
      className="application-workspace mx-auto w-full max-w-[960px] bg-surface p-4 sm:my-6 sm:rounded-3xl sm:border sm:p-8"
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          ref={heading}
          tabIndex={-1}
          id="intake-heading"
          className="text-lg font-semibold focus:outline-none"
        >
          {change
            ? 'Confirm your change'
            : view === 'BirthDate' ? 'Date of birth'
            : view === 'Application'
              ? scanReady ? 'Your information is ready to review' : 'CDS application'
              : view === 'ClearDraft'
                ? 'Clear your application draft?'
                : view === 'Complete' && complete
                  ? 'Your application draft is prepared'
                  : hasProposal
                    ? 'Use these details?'
                    : preparing
                      ? 'Let’s prepare your CDS application'
                      : completing
                        ? 'One more detail'
                        : summary
                          ? 'Application preparation'
                          : missing
                            ? 'What’s still needed'
                            : 'Check your prepared details'}
        </h2>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            announceScan(false);
            offer({});
            offerChange(null);
            show('');
          }}
        >
          {{en:"Back to chat",si:"සංවාදයට",ta:"உரையாடலுக்கு"}[language]}
        </Button>
      </div>

      {!hasProposal && ['Review', 'Complete'].includes(view) && (
        <Button className="my-2" onClick={() => show('Application')}>
          Fill my application
        </Button>
      )}
      {scanReady && view !== 'ClearDraft' && (
        <p role="status" className="activity-check my-2 text-sm text-primary">
          {scanReady} Check the English fields and confirm each suggestion.
        </p>
      )}
      {operation && <AgentActivity steps={[{label:operation,status:'running'}]} />}
      {mutationNotice && <p role="status">{mutationNotice}</p>}
      {change ? (
        <div className="mt-4 space-y-3 text-sm">
          {[change,...change.others??[]].map(change=><div key={change.key}>
          <p className="font-semibold">{fields.find(field => field.key === change.key)?.template?.label[language] ?? change.label}</p>
          <p>{editCopy.review}</p>
          <p className="break-words">{editCopy.current} · {change.key === 'dividend_bank_account' && change.before?.value ? '•••• ' + change.before.value.slice(-4) : change.key === 'date_of_birth' && change.before?.value ? displayDate(change.before.value) : change.before?.value || editCopy.blank}</p>
          <p className="break-words">{editCopy.proposed} · {change.key === 'dividend_bank_account' && !change.remove ? '•••• ' + change.value.slice(-4) : change.remove ? 'Remove from private draft' : change.key === 'date_of_birth' ? displayDate(change.value) : change.value}</p>
          {change.key === 'date_of_birth' && <p>Dates use DD/MM/YYYY. Check against your NIC before confirming.</p>}
          {isProperNameField(change.key) && !change.remove && <p>{formCopy[language].review}</p>}
          {change.key === 'full_legal_name' && language === 'en' && (
            <p>
              Use the full English name on your identity document. Confirming changes the draft and
              reopens related name checks. Your original evidence stays unchanged.
            </p>
          )}
          </div>)}
          {status !== 'Saved' && <DraftStatus />}
          <Button
            disabled={status !== 'Saved'}
            onClick={() => {
              if (!confirmChange()) {
                setNote('The answer changed. Ask again to review the latest value.');
                return;
              }
              onAccepted();
              show('Review');
            }}
          >
            {change.remove ? editCopy.remove : editCopy.save}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              offerChange(null);
              onAccepted();
            }}
          >
            {editCopy.cancel}
          </Button>
          {note && <p role="alert">{note}</p>}
        </div>
      ) : view === 'BirthDate' ? (
        <div className="space-y-3">
          <DraftStatus />
          <p>Use DD/MM/YYYY or YYYY-MM-DD. Check your date of birth against your NIC.</p>
          {ready && <Details language={language} keys={['date_of_birth']} question />}
        </div>
      ) : view === 'ClearDraft' ? (
        <div className="mt-3 grid gap-3 text-sm">
          <p role="alert">
            This permanently removes your private preparation answers and suggestions. Broker application
            records and uploaded documents remain. You will need to enter these details again.
          </p>
          <PersonalDataDeletionCard />
          <Button variant="outline" onClick={() => show('')}>
            Keep my draft
          </Button>
        </div>
      ) : view === 'Application' ? (
        <ApplicationCard language={language} {...reviewActions} applicationId={applicationId} documents={documents} key={applicationId} />
      ) : hasProposal ? (
        <div className="mt-3 space-y-3 text-sm">
          <p>
            {fields
              .filter((field) => proposal[field.key])
              .map((field) => field.label + ' · ' + proposal[field.key].value)
              .join(' • ')}
          </p>
          <Button
            disabled={!ready}
            onClick={() => {
              add(proposal);
              offer({});
              onAccepted();
              show('Review');
            }}
          >
            Add for review
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              offer({});
              onAccepted();
            }}
          >
            Discard
          </Button>
        </div>
      ) : (
        <>
          <RegistrationSteps step={step} language={language}/>
          <DraftStatus />
          {ready && (
            <div className="mt-4 space-y-4">
              {preparing && (
                <>
                  <p className="text-sm">
                    {profile.displayName?.trim().split(/\s+/)[0] || 'Welcome'}, what is your occupation or role? I’ll use it to suggest relevant answers for you to confirm.
                  </p>
                  <label className="block text-sm font-medium">
                    Occupation or role
                    <input className="mt-2 block w-full rounded-lg border bg-background p-2 text-base"
                      placeholder="Software engineer, teacher or student" maxLength={80}
                      value={role} onChange={event => setRole(event.target.value)} />
                  </label>
                  <label className="block text-sm font-medium">
                    Employment status
                    <select className="mt-2 block w-full rounded-lg border bg-background p-2 text-base"
                      value={workStatus} onChange={event => setWorkStatus(event.target.value)}>
                      <option value="">Choose a status if applicable</option>
                      <option value="employed">Employed</option>
                      <option value="self_employed">Self-employed</option>
                      <option value="student">Student</option>
                      <option value="retired">Retired</option>
                      <option value="unemployed">Unemployed</option>
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Introduction <span className="text-muted-foreground">(optional)</span>
                    <textarea
                      rows={2}
                      maxLength={800}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      className="mt-2 block w-full rounded-lg border border-border bg-background p-2 text-base"
                      placeholder="I work as a teacher and want to invest part of my salary."
                    />
                  </label>
                  {note && (
                    <p role="status" className="text-sm">
                      {note}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {!role.trim() && !text.trim() && !workStatus && <Button onClick={openDocuments}>Add documents</Button>}
                    {(role.trim() || workStatus || text.trim()) && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          const found = introductionAnswers(role, workStatus, text, draft);
                          if (role.trim() && !found.occupation && !/^(?:student|retired|unemployed|self[- ]employed|employed)$/i.test(role.trim())) {
                            setNote('Enter a short occupation or role in English.');
                            return;
                          }
                          if (!Object.keys(found).length) {
                            setNote(
                              'Try a short description of your work or continue with your documents.',
                            );
                            return;
                          }
                          add(found);
                          setRole('');
                          setWorkStatus('');
                          setText('');
                          setNote('');
                          openDocuments();
                        }}
                      >
                        Save introduction and add documents
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => show('Question:employment_status')}>
                      Answer a question
                    </Button>
                  </div>
                </>
              )}

              {view === 'Complete' && complete && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-2 rounded-xl bg-primary/10 p-3"
                >
                  <p className="font-medium">
                    <span aria-hidden="true">✓ </span>
                    {state.confirmed} of {state.total} required draft answers confirmed and saved
                  </p>
                  <p className="text-sm">
                    Review or edit your information below. Identity checks, approved agreements and
                    consent still need review.
                  </p>
                  <p className="text-xs">
                    {state.evidence.filter((item) => item.read).length} document types with saved scan
                    details
                  </p>
                </motion.div>
              )}
              {focused && (
                <>
                  <p className="text-sm text-muted-foreground">
                    Check the details you’ve shared. Open a section to make changes.
                  </p>
                  <EvidenceCheck />
                  {state.notices.map((notice) => (
                    <p key={notice} role="status" className="text-sm">
                      {notice}
                    </p>
                  ))}
                  {state.groups.map((group) => {
                    const rows = scope.filter((field) => group.groups.includes(field.group));
                    if (!rows.length && group.id !== 'personal' && !group.groups.includes(view))
                      return null;
                    if (view === 'Suggestions' && !rows.length) return null;
                    const needsReview = rows.filter((field) => field.status !== 'Confirmed').length;
                    const batch = confirmationBatch(
                      draft,
                      rows.filter(field=>!sensitiveField(field.key) && !field.template?.isComplianceQuestion && !/legal_name|date_of_birth/.test(field.key)).map((field) => field.key),
                    );
                    return (
                      <details
                        key={group.id + view}
                        open={
                          group.groups.includes(view) || view === 'Review' ||
                          rows.some((field) => field.status === 'Conflict' || field.invalid)
                        }
                        className="rounded-xl border border-border px-3 py-2"
                      >
                        <summary className="cursor-pointer py-2 text-sm font-medium">
                          {group.label}
                          {needsReview > 0 && (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              {needsReview} to review
                            </span>
                          )}
                        </summary>
                        {group.id === 'personal' && view !== 'Suggestions' && (
                          <p className="mb-3 break-words text-sm">
                            {profile.email} ·{' '}
                            {profile.emailVerified ? 'Verified email' : 'Email pending'}
                            <br />
                            {profile.phoneVerified && profile.phoneNumber + ' · Verified mobile'}
                          </p>
                        )}
                        {!rows.length && (
                          <p className="text-sm text-muted-foreground">
                            No saved answers in this section yet.
                          </p>
                        )}
                        {rows.map(field=>{
                          const item=draft[field.key];
                          if (!item?.value && !item?.conflict) return null;
                          const masked=sensitiveField(field.key);
                          const open=editingEvidence===field.key;
                          return <div key={field.key} className="border-t py-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0 break-words">
                                <p className="text-sm text-muted-foreground">{field.template?.label[language] ?? field.label}</p>
                                <strong>{masked?'•••• '+item.value.slice(-4):item.value}</strong>
                                <p className="text-sm">{field.status==='Conflict'?'Compare answers':field.status==='Confirmed'?'Confirmed':'Review needed'}</p>
                              </div>
                              {field.status!=='Conflict' && <Button variant="outline" onClick={()=>setEditingEvidence(open?'':field.key)} aria-expanded={open}>{open?'Close':'Review'}</Button>}
                            </div>
                            {(open || field.status==='Conflict') && <Details language={language} keys={[field.key]} />}
                          </div>
                        })}
                        {Object.keys(batch).length > 1 && view !== 'Suggestions' && (
                          <Button size="sm" className="mt-3" onClick={() => add(batch, true)}>
                            Confirm these {Object.keys(batch).length} answers
                          </Button>
                        )}
                      </details>
                    );
                  })}
                  {scopedFields.length > 0 && (
                    <Button variant="outline" onClick={() => show('Question:' + scopedFields[0].key)}>
                      Answer a question about this section
                    </Button>
                  )}
                </>
              )}

              {completing &&
                (() => {
                  const selected =
                    state.list.find(
                      (field) => 'Question:' + field.key === view,
                    ) ?? state.next;
                  return selected ? (
                    <Details
                      language={language}
                      key={selected.key}
                      keys={[selected.key]}
                      question
                      onEdit={(key) => show('Question:' + key)}
                    />
                  ) : (
                    <p className="text-sm">
                      You’ve answered the questions currently required for this draft.
                    </p>
                  );
                })()}

              {missing && (
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {state.questions
                    .filter((field) => field.status === 'Missing')
                    .map((field) => (
                      <li key={field.key}><button className="text-left font-medium text-primary underline-offset-4 hover:underline" onClick={()=>show('Question:'+field.key)}>{field.template?.label[language] ?? field.label} →</button></li>
                    ))}
                  {state.gaps.conflicts.length > 0 && (
                    <li>{state.gaps.conflicts.length} conflicting answers to check</li>
                  )}
                  {state.gaps.invalid.length > 0 && (
                    <li>{state.gaps.invalid.length} answers to correct</li>
                  )}
                  {state.missingEvidence.length > 0 && (
                    <li>{state.missingEvidence.length} core documents without saved scan details</li>
                  )}
                  <li>Staff identity review and consent</li>
                </ul>
              )}

              {summary && (
                <>
                  <p className="text-sm">
                    {state.confirmed} of {state.total} required draft answers confirmed
                  </p>
                  <progress
                    className="h-1.5 w-full accent-primary"
                    aria-label="Required draft answers confirmed"
                    value={state.confirmed}
                    max={state.total || 1}
                  />
                  <ul className="space-y-2 text-sm">
                    {state.groups
                      .filter((group) => group.openRequirements || group.rows.length)
                      .map((group) => (
                        <li key={group.id} className="flex flex-wrap justify-between gap-1">
                          <span>{group.label}</span>
                          <span>
                            {group.openRequirements
                              ? group.openRequirements + ' answers outstanding'
                              : 'Draft answers complete'}
                          </span>
                        </li>
                      ))}
                  </ul>
                  <p className="text-sm">Check the application and documents before submitting for review.</p>
                  <Button onClick={() => show('Application')}>Open application</Button>
                </>
              )}

              {!preparing && (
                <div className="flex flex-wrap gap-2">
                  {!['Review', 'Complete'].includes(view) && (
                    <Button onClick={() => show('Application')}>Fill my application</Button>
                  )}
                  {!completing && state.next && <Button onClick={() => show('Next')}>Continue</Button>}
                  {view !== 'Review' && view !== 'Complete' && (
                    <Button variant="outline" onClick={() => show('Review')}>
                      Review my details
                    </Button>
                  )}
                  {!summary && (
                    <Button variant="ghost" onClick={() => show('Readiness')}>
                      Check progress
                    </Button>
                  )}
                  <Button variant="ghost" onClick={openDocuments}>
                    Add documents
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
