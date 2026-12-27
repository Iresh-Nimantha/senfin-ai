import type { SupabaseClient } from '@supabase/supabase-js';
import { draftSchema } from '../routes/draft-schema';
import { inspectDraft } from '../../src/lib/onboarding/intake';
import { canonicalField } from '../../src/lib/onboarding/application-tools';
import type { Draft } from '../../src/lib/documents/scan';

type Locale = 'en' | 'si' | 'ta';
export function applicantQuery(text:string) {
  if (/what documents (?:have i|did i) upload|my uploaded documents|list my documents|මගේ ලේඛන|என் ஆவண/i.test(text)) return 'documents';
  if (!/\b(?:my|on file|have i|did i|do you have|have you saved)\b|මගේ|என்|எனது|mage /i.test(text) ||
      !/\?|^(?:show|tell|read|what|which|have|did|do|is|where|list|මගේ|என்|எனது|mage )/i.test(text)) return;
  if (/රැකියාව|தொழில்|rakiyawa|occupation|job title/i.test(text)) return 'occupation';
  if (/\btin\b|tax identification/i.test(text)) return 'tin_number';
  const match = /(?:my|මගේ|என்|எனது) (?:current |saved )?(.+?)(?: on file| saved| confirmed)?[?.!]*$/i.exec(text);
  return match && canonicalField(match[1]) || undefined;
}

export function fieldStatus(draft:Draft, key:string) {
  const item = draft[key];
  if (!item?.value || item.rejected) return {state:'missing'} as const;
  const field = inspectDraft(draft).list.find(f => f.key === key);
  if (!field || item.conflict || item.supersededEvidence || field.invalid) return {state:'review'} as const;
  if (!item.confirmed) return {state:item.page ? 'evidence' : 'candidate'} as const;
  // No identifiers or free-form applicant text in history, tools or public retrieval.
  const occupation = key === 'occupation' && /^[a-zA-Z .&'()-]{2,65}$/.test(item.value) ? item.value : undefined;
  return {state:'confirmed',occupation} as const;
}

export async function applicantAnswer(db:SupabaseClient|null, owner:string|null, application:string|null,
  key:string, lang:Locale) {
  const copy = (en:string,si:string,ta:string) => ({en,si,ta})[lang];
  if (!db || !owner) return copy('Sign in with a verified email to review your information.','ඔබේ තොරතුරු බැලීමට තහවුරු කළ විද්‍යුත් තැපෑලෙන් පිවිසෙන්න.','உங்கள் விவரங்களைப் பார்க்க சரிபார்க்கப்பட்ட மின்னஞ்சல் மூலம் உள்நுழையவும்.');
  const unavailable = copy('I couldn’t verify this information. Please retry in your application.','තොරතුරු තහවුරු කළ නොහැක. අයදුම්පතේ නැවත උත්සාහ කරන්න.','விவரங்களைச் சரிபார்க்க முடியவில்லை. விண்ணப்பத்தில் மீண்டும் முயற்சிக்கவும்.');
  try {
    if (key === 'documents') {
      if (!application) return unavailable;
      const {data,error} = await db.from('senfin_documents').select('document_type')
        .eq('owner_user_id',owner).eq('application_id',application).neq('status','rejected');
      if (error || !data) return unavailable;
      const types = [...new Set(data.map(d=>d.document_type).filter(t=>typeof t === 'string' && /^[a-z_]{2,60}$/.test(t)))];
      return types.length ? copy('Documents on file','සුරැකි ලේඛන','சேமித்த ஆவணங்கள்')+' · '+types.map(t=>t.replaceAll('_',' ')).join(', ')
        : copy('No documents found for this application.','මෙම අයදුම්පතට ලේඛන හමු නොවීය.','இந்த விண்ணப்பத்தில் ஆவணங்கள் இல்லை.');
    }
    const {data,error} = await db.from('senfin_applicant_drafts').select('payload').eq('user_id',owner).maybeSingle();
    const draft = draftSchema.safeParse(data ? data.payload : {});
    if (error || !draft.success) return unavailable;
    const result = fieldStatus(draft.data,key);
    const label = key === 'tin_number' ? 'TIN' : key.replaceAll('_',' ');
    const description = {
      missing:copy('No saved answer','සුරැකි පිළිතුරක් නැත','சேமித்த பதில் இல்லை'),
      review:copy('Needs review in your application','අයදුම්පතේ පරීක්ෂා කරන්න','விண்ணப்பத்தில் சரிபார்க்கவும்'),
      candidate:copy('Suggested answer, awaiting confirmation','තහවුරු නොකළ යෝජනාවකි','உறுதிப்படுத்தாத பரிந்துரை'),
      evidence:copy('Found in a document, awaiting confirmation','ලේඛනයකින් හමු විය. තහවුරු කළ යුතුය','ஆவணத்தில் கண்டறியப்பட்டது. உறுதிப்படுத்த வேண்டும்'),
      confirmed:copy('Confirmed by you','ඔබ තහවුරු කර ඇත','நீங்கள் உறுதிப்படுத்தியுள்ளீர்கள்'),
    }[result.state];
    return [label,description,result.occupation].filter(Boolean).join(' · ');
  } catch { return unavailable; }
}
